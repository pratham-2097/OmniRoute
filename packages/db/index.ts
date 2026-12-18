import { PrismaClient } from "./generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const connectionString =
  process.env.NODE_ENV === "test"
    ? process.env.DATABASE_URL_TEST
    : process.env.DATABASE_URL;
if (process.env.NODE_ENV === "test") {
  if (!connectionString) throw new Error("DATABASE_URL_TEST is required");
  const target = new URL(connectionString);
  const app = process.env.DATABASE_URL
    ? new URL(process.env.DATABASE_URL)
    : undefined;
  if (
    app &&
    target.hostname === app.hostname &&
    (target.port || "5432") === (app.port || "5432") &&
    target.pathname === app.pathname
  )
    throw new Error("DATABASE_URL_TEST must differ from DATABASE_URL");
}
const adapter = new PrismaPg({
  connectionString: connectionString!,
});

export const prisma = new PrismaClient({
  adapter,
});
export type { ApiFormat, ProviderKind } from "./generated/prisma/client";

export type { ClientKind } from "./generated/prisma/client";
