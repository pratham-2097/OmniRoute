import { expect, test } from "bun:test";
import { loadEnv, adminEnvSchema, dashboardEnvSchema } from "./env";
test("defaults and numeric ports are parsed", () => {
  expect(
    loadEnv(dashboardEnvSchema, {
      BUN_PUBLIC_ADMIN_API_URL: "https://example.com",
      DASHBOARD_PORT: "4321",
    }).DASHBOARD_PORT,
  ).toBe(4321);
  expect(
    loadEnv(dashboardEnvSchema, {
      BUN_PUBLIC_ADMIN_API_URL: "https://example.com",
    }).DASHBOARD_PORT,
  ).toBe(3001);
});
test("validation names fields without exposing values", () => {
  expect(() =>
    loadEnv(adminEnvSchema, { JWT_SECRET: "secret-marker" }),
  ).toThrow("JWT_SECRET");
  try {
    loadEnv(adminEnvSchema, { JWT_SECRET: "secret-marker" });
  } catch (error) {
    expect(String(error)).not.toContain("secret-marker");
  }
});
