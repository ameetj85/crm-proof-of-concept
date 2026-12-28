import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
}

// After `prisma generate`, hot reloading brings in a new PrismaClient class. A cached client of the
// old class doesn't know the new schema, so replace it instead of requiring a dev server restart.
const cached = globalForPrisma.prisma;
export const prisma = cached instanceof PrismaClient ? cached : createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
