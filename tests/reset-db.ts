import { execSync } from "node:child_process";
import { rmSync } from "node:fs";

if (process.env.DATABASE_URL !== "file:./test.db") {
  throw new Error("Refusing to reset anything but file:./test.db");
}
for (const suffix of ["", "-journal", "-wal", "-shm"]) rmSync(`test.db${suffix}`, { force: true });
rmSync("tests/.backups", { recursive: true, force: true });
execSync("prisma migrate deploy && prisma generate && prisma db seed", { stdio: "inherit" });
