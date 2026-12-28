import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

// No "server-only" here: the npm scripts import this file too.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export function databaseFile() {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.startsWith("file:")) throw new Error("DATABASE_URL must point to a SQLite file");
  return path.resolve(/* turbopackIgnore: true */ process.cwd(), url.slice("file:".length));
}

export const backupFolder = () =>
  path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.BACKUP_DIR || "backups");

export const keepCount = () => Math.max(1, Math.trunc(Number(process.env.BACKUP_KEEP)) || 14);

export type Backup = { name: string; file: string; createdAt: Date; size: number; safety: boolean };

const SAFETY = "before-restore-";

/** Every backup of the current database, newest first. `safety` marks copies made by a restore. */
export function listBackups(): Backup[] {
  const database = path.parse(databaseFile()).name;
  let files: string[];
  try {
    files = readdirSync(backupFolder());
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return files
    .flatMap((name) => {
      const safety = name.startsWith(SAFETY);
      const rest = safety ? name.slice(SAFETY.length) : name;
      if (!rest.startsWith(`${database}-`)) return [];
      const stamp = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z\.db$/.exec(
        rest.slice(database.length + 1),
      );
      if (!stamp) return [];
      const file = path.join(backupFolder(), name);
      const createdAt = new Date(`${stamp[1]}T${stamp[2]}:${stamp[3]}:${stamp[4]}.${stamp[5]}Z`);
      return [{ name, file, createdAt, size: statSync(file).size, safety }];
    })
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/** Finds a backup by a name that came from the browser. Only listed files can ever match. */
export const findBackup = (name: string) => listBackups().find((b) => b.name === name);

function assertHealthy(db: Database.Database, file: string) {
  const result = db.pragma("integrity_check", { simple: true });
  if (result !== "ok") throw new Error(`${file} is damaged: ${result}`);
}

const hasTable = (db: Database.Database, name: string) =>
  Boolean(db.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(name));

function migrations(db: Database.Database) {
  if (!hasTable(db, "_prisma_migrations")) return null;
  const rows = db.prepare(
    "select migration_name from _prisma_migrations where rolled_back_at is null order by migration_name",
  );
  return rows.pluck().all().join();
}

/**
 * Whether the app can restore this backup itself. "older" means that the database's structure has
 * changed since, so `npm run restore` and then a migration are needed.
 */
export function checkBackup(file: string): "ready" | "older" | "damaged" {
  try {
    const [backup, live] = [file, databaseFile()].map(
      (f) => new Database(f, { readonly: true, fileMustExist: true }),
    );
    try {
      assertHealthy(backup, file);
      const version = migrations(backup);
      if (version === null) return "damaged";
      return version === migrations(live) ? "ready" : "older";
    } finally {
      backup.close();
      live.close();
    }
  } catch {
    return "damaged";
  }
}

/**
 * Uses SQLite's own backup, which is safe while the app is running. Copying the file isn't.
 * It copies everything in one step, so that no request sees or blocks a half-finished copy.
 */
async function copyPages(source: Database.Database, target: string) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const { totalPages } = await source.backup(target, { progress: () => 0x7fffffff });
    // If a file is locked, the library reports success with no pages instead of failing.
    if (totalPages > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("The database is busy. Nothing was changed. Try again in a moment.");
}

async function copyDatabase(target: string) {
  mkdirSync(path.dirname(target), { recursive: true });
  const partial = `${target}.partial`;
  const source = new Database(databaseFile(), { readonly: true, fileMustExist: true });
  try {
    await copyPages(source, partial);
  } finally {
    source.close();
  }
  const copy = new Database(partial);
  try {
    copy.pragma("journal_mode = DELETE"); // so that the backup is a single file
    assertHealthy(copy, partial);
  } finally {
    copy.close();
  }
  renameSync(partial, target);
  return target;
}

const timestamp = () => new Date().toISOString().replace(/[:.]/g, "-");

/** Makes a checked copy, then deletes the oldest ones beyond BACKUP_KEEP. */
export async function backupDatabase() {
  const name = path.parse(databaseFile()).name;
  const file = await copyDatabase(path.join(backupFolder(), `${name}-${timestamp()}.db`));
  const daily = listBackups().filter((b) => !b.safety);
  for (const old of daily.slice(keepCount())) rmSync(old.file);
  return file;
}

type Actor = { id: string | null; name: string };

/**
 * Replaces the database's contents and returns a copy of what was there before. Everyone is signed
 * out: otherwise sessions and reset links that were cancelled since the backup would work again.
 */
export async function restoreDatabase(file: string, actor: Actor) {
  const stamp = timestamp();
  const staged = path.join(backupFolder(), `restore-${stamp}.partial`);
  mkdirSync(backupFolder(), { recursive: true });
  try {
    const backup = new Database(file, { readonly: true, fileMustExist: true });
    try {
      assertHealthy(backup, file);
      if (!hasTable(backup, "_prisma_migrations")) throw new Error(`${file} isn't a CRM backup`);
      await copyPages(backup, staged);
    } finally {
      backup.close();
    }
    const copy = new Database(staged);
    try {
      // Prepared on a copy, so the live database changes in one step or not at all.
      for (const table of ["Session", "Verification"]) {
        if (hasTable(copy, table)) copy.exec(`delete from "${table}"`);
      }
      if (hasTable(copy, "AuditLog")) {
        copy
          .prepare(
            `insert into "AuditLog" (id, createdAt, actorId, actorName, action, entityType, entityId, summary)
             values (?, ?, ?, ?, 'backup.restore', 'backup', ?, ?)`,
          )
          .run(
            randomUUID(),
            new Date().toISOString().replace("Z", "+00:00"), // the format Prisma stores
            actor.id,
            actor.name,
            path.basename(file),
            `Restored the database from ${path.basename(file)}`,
          );
      }
      const name = path.parse(databaseFile()).name;
      const before = await copyDatabase(path.join(backupFolder(), `${SAFETY}${name}-${stamp}.db`));
      await copyPages(copy, databaseFile());
      return before;
    } finally {
      copy.close();
    }
  } finally {
    rmSync(staged, { force: true });
  }
}

/** Restoring a backup without this admin in it would lock them out. */
export function hasActiveAdmin(file: string, userId: string) {
  const backup = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const admin = backup.prepare(`select 1 from "User" where id = ? and role = 'admin' and banned is not 1`);
    return Boolean(admin.get(userId));
  } finally {
    backup.close();
  }
}

export async function backupIfDue() {
  const newest = listBackups().find((b) => !b.safety);
  if (newest && Date.now() - newest.createdAt.getTime() < DAY) return null;
  return backupDatabase();
}

const globalForBackups = globalThis as unknown as {
  backupTimer?: NodeJS.Timeout;
  backupError?: string;
};

/** Why the last automatic backup failed, if it did. */
export const lastBackupError = () => globalForBackups.backupError;

/** Checks at startup and every hour, so a restart or a sleeping computer doesn't skip a day. */
export function scheduleBackups() {
  if (globalForBackups.backupTimer) return;
  const run = () =>
    backupIfDue()
      .then((file) => {
        globalForBackups.backupError = undefined;
        if (file) console.log(`Database backed up to ${file}`);
      })
      .catch((error) => {
        globalForBackups.backupError = error instanceof Error ? error.message : String(error);
        console.error("DATABASE BACKUP FAILED:", error);
      });
  globalForBackups.backupTimer = setInterval(run, HOUR);
  globalForBackups.backupTimer.unref();
  void run();
}
