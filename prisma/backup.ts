import "dotenv/config";
import { backupDatabase } from "../src/lib/backup";

backupDatabase().then(
  (file) => console.log(`Backed up to ${file}`),
  (error) => {
    console.error(error.message);
    process.exitCode = 1;
  },
);
