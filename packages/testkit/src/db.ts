import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../db/generated/prisma/client";

export function testDatabaseUrl(
  source: Record<string, string | undefined> = process.env,
): string {
  const test = source.DATABASE_URL_TEST;
  if (!test) throw new Error("DATABASE_URL_TEST is required");
  const target = new URL(test);
  if (!/^postgres(ql)?:$/.test(target.protocol))
    throw new Error("DATABASE_URL_TEST must use PostgreSQL");
  if (source.DATABASE_URL) {
    const app = new URL(source.DATABASE_URL);
    if (
      target.hostname === app.hostname &&
      (target.port || "5432") === (app.port || "5432") &&
      target.pathname === app.pathname
    )
      throw new Error("DATABASE_URL_TEST must differ from DATABASE_URL");
  }
  if (source.NODE_ENV === "production")
    throw new Error("Test database helpers refuse production");
  return test;
}

export async function resetDb(): Promise<void> {
  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString: testDatabaseUrl() }),
  });
  try {
    await client.$executeRaw`TRUNCATE TABLE "Conversation", "ModelProviderMapping", "Model", "Company", "Provider", "OnrampTransaction", "ApiKey", "User" RESTART IDENTITY CASCADE`;
  } finally {
    await client.$disconnect();
  }
}
