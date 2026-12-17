import { gatewayEnvSchema, loadEnv } from "shared";
export function upstreamTimeouts() {
  const env = loadEnv(gatewayEnvSchema);
  return {
    firstByteMs: env.UPSTREAM_FIRST_BYTE_TIMEOUT_MS,
    idleMs: env.UPSTREAM_IDLE_TIMEOUT_MS,
    totalMs: env.UPSTREAM_TOTAL_TIMEOUT_MS,
  };
}
