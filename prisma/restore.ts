import "dotenv/config";
import { databaseFile, listBackups, restoreDatabase } from "../src/lib/backup";

async function main() {
  const file = process.argv[2];
  if (!file) {
    const backups = listBackups();
    console.log("Usage: npm run restore -- <backup file>\n");
    console.log(
      backups.length
        ? `Newest first:\n${backups.map((b) => b.file).join("\n")}`
        : "There are no backups yet.",
    );
    process.exitCode = 1;
    return;
  }
  const before = await restoreDatabase(file, { id: null, name: "Command line" });
  console.log(`Restored ${databaseFile()} from ${file}`);
  console.log(`What was there before is in ${before}`);
  console.log("Now run `npx prisma migrate deploy`, then restart the app.");
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
