import { expect, test } from "bun:test";
import { assertDevDatabase } from "./dev-only";
test("development scripts reject production and unsafe database names", () => {
  for (const DATABASE_URL of [
    "postgres://fixture@localhost/omniroute",
    "postgres://fixture@example.com/project_dev",
    "postgres://fixture@example.com/project_demo",
  ])
    expect(() =>
      assertDevDatabase({ DATABASE_URL, NODE_ENV: "development" }),
    ).not.toThrow();
  for (const DATABASE_URL of [
    "postgres://fixture@example.com/omniroute",
    "postgres://fixture@localhost/project_test",
  ])
    expect(() =>
      assertDevDatabase({ DATABASE_URL, NODE_ENV: "development" }),
    ).toThrow();
  expect(() =>
    assertDevDatabase({
      DATABASE_URL: "postgres://fixture@localhost/omniroute",
      NODE_ENV: "production",
    }),
  ).toThrow();
});
