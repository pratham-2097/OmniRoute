import { Type, type Static, type TSchema } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";

export function loadEnv<T extends TSchema>(
  schema: T,
  source: Record<string, string | undefined> = process.env,
): Static<T> {
  const input = Object.fromEntries(
    Object.entries(source).filter(
      ([, value]) => value !== undefined && value !== "",
    ),
  );
  const result = Value.Convert(schema, Value.Default(schema, input));
  const errors = [...Value.Errors(schema, result)];
  if (errors.length)
    throw new Error(
      `Invalid or missing environment variables: ${[...new Set(errors.map((error) => error.path.slice(1)))].join(", ")}`,
    );
  return result as Static<T>;
}
const port = (value: number) =>
  Type.Integer({ minimum: 1, maximum: 65535, default: value });
export const adminEnvSchema = Type.Object({
  MAX_BODY_BYTES: Type.Integer({ minimum: 1, default: 33554432 }),
  OPENAPI_PUBLIC: Type.Boolean({ default: false }),
  DATABASE_URL: Type.String({ minLength: 1 }),
  REDIS_URL: Type.String({ minLength: 1 }),
  JWT_SECRET: Type.String({ minLength: 32 }),
  CORS_ORIGINS: Type.String({ minLength: 1 }),
  ADMIN_API_PORT: port(3000),
  SIGNUP_GRANT_MICROS: Type.String({
    pattern: "^[0-9]+$",
    maxLength: 19,
    default: "0",
  }),
  SIGNIN_MAX_ATTEMPTS: Type.Integer({ minimum: 1, default: 10 }),
  SIGNIN_WINDOW_SECONDS: Type.Integer({ minimum: 1, default: 900 }),
  JWT_TTL_SECONDS: Type.Integer({ minimum: 1, default: 604800 }),
  COOKIE_SECURE: Type.Boolean({ default: true }),
});
export const dashboardEnvSchema = Type.Object({
  BUN_PUBLIC_ADMIN_API_URL: Type.String({ minLength: 1 }),
  DASHBOARD_PORT: port(3001),
});

export const gatewayEnvSchema = Type.Object({
  MAX_BODY_BYTES: Type.Integer({ minimum: 1, default: 33554432 }),
  REDIS_URL: Type.String({ minLength: 1 }),
  RETRY_MAX_ATTEMPTS: Type.Integer({ minimum: 1, default: 2 }),
  CB_FAILURE_THRESHOLD: Type.Integer({ minimum: 1, default: 5 }),
  CB_OPEN_SECONDS: Type.Integer({ minimum: 1, default: 30 }),
  OPENAPI_PUBLIC: Type.Boolean({ default: true }),
  RESERVE_MAX_MICROS: Type.String({ pattern: "^[0-9]+$", default: "2000000" }),
  DEFAULT_MAX_OUTPUT_TOKENS_FOR_RESERVE: Type.Integer({
    minimum: 1,
    default: 4096,
  }),
  ANTHROPIC_DEFAULT_MAX_TOKENS: Type.Integer({ minimum: 1, default: 4096 }),
  UPSTREAM_FIRST_BYTE_TIMEOUT_MS: Type.Integer({ minimum: 1, default: 120000 }),
  UPSTREAM_IDLE_TIMEOUT_MS: Type.Integer({ minimum: 1, default: 60000 }),
  UPSTREAM_TOTAL_TIMEOUT_MS: Type.Integer({ minimum: 1, default: 900000 }),
  DATABASE_URL: Type.String({ minLength: 1 }),
  GATEWAY_PORT: port(4000),
});

export const conformanceEnvSchema = Type.Object({
  CONFORMANCE_RECORD_DIR: Type.Optional(Type.String({ minLength: 1 })),
  NODE_ENV: Type.Optional(Type.String()),
});
