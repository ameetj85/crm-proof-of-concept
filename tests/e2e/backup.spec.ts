import { execFileSync } from "node:child_process";
import { readdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import Database from "better-sqlite3";
import { backupDatabase, backupIfDue, checkBackup, listBackups } from "../../src/lib/backup";

test("backs up daily, keeps the newest, and restores", async ({}, info) => {
  const file = info.outputPath("crm.db");
  const folder = info.outputPath("backups");
  const env = { DATABASE_URL: `file:${file}`, BACKUP_DIR: folder, BACKUP_KEEP: "2" };
  const run = (script: string, ...args: string[]) =>
    execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", `prisma/${script}.ts`, ...args], {
      env: { ...process.env, ...env },
      stdio: "pipe",
    }).toString();
  const original = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);

  const db = new Database(file); // stays open, like the running app
  try {
    db.pragma("journal_mode = WAL");
    db.exec(
      "create table _prisma_migrations (id); create table Note (text); insert into Note values ('first')",
    );

    expect(run("backup")).toContain("Backed up to");
    expect(await backupIfDue()).toBeNull();
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000).toISOString().replace(/[:.]/g, "-");
    const first = path.join(folder, `crm-${twoDaysAgo}.db`);
    renameSync(listBackups()[0].file, first);
    expect(await backupIfDue()).not.toBeNull();
    expect(listBackups()).toHaveLength(2);

    db.exec("update Note set text = 'second'");
    expect(run("restore", first)).toContain("Restored");
    expect(db.prepare("select text from Note").pluck().get()).toBe("first");
    const before = readdirSync(folder).find((f) => f.startsWith("before-restore-"))!;
    const safety = new Database(path.join(folder, before), { readonly: true });
    expect(safety.prepare("select text from Note").pluck().get()).toBe("second");
    safety.close();

    await new Promise((r) => setTimeout(r, 5));
    run("backup");
    const names = listBackups().map((b) => b.file);
    expect(names).toHaveLength(3); // two regular ones and the safety copy
    expect(names).not.toContain(first);
    expect(readdirSync(folder)).toContain(before);

    // A locked database must delay the backup, not produce an empty one.
    db.pragma("journal_mode = DELETE");
    db.exec("begin exclusive");
    setTimeout(() => db.exec("commit"), 600);
    const copy = new Database(await backupDatabase(), { readonly: true });
    expect(copy.prepare("select text from Note").pluck().get()).toBe("first");
    copy.close();

    const junk = info.outputPath("junk.db");
    writeFileSync(junk, "not a database, just some text that is long enough to look like a file");
    expect(checkBackup(junk)).toBe("damaged");
    expect(() => run("restore", junk)).toThrow();
    expect(db.prepare("select text from Note").pluck().get()).toBe("first");
  } finally {
    db.close();
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
