import { expect, test } from "bun:test";
import { testDatabaseUrl } from "./db";
test("database helpers refuse absent, production, and shared database targets", () => {
  expect(() => testDatabaseUrl({})).toThrow("DATABASE_URL_TEST");
  expect(() =>
    testDatabaseUrl({
      DATABASE_URL_TEST: "postgresql://user:fake@example.com/test",
      NODE_ENV: "production",
    }),
  ).toThrow("production");
  expect(() =>
    testDatabaseUrl({
      DATABASE_URL: "postgresql://user:fake@example.com/app",
      DATABASE_URL_TEST:
        "postgresql://other:fake@example.com:5432/app?sslmode=require",
    }),
  ).toThrow("must differ");
  expect(
    testDatabaseUrl({
      DATABASE_URL: "postgresql://user:fake@example.com/app",
      DATABASE_URL_TEST: "postgresql://user:fake@example.com/test",
    }),
  ).toEndWith("/test");
});
