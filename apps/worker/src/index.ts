import { loadEnv, log, createRedis, closeRedis } from "shared";
import { prisma } from "db";
import { Type } from "@sinclair/typebox";
import { purgeRecordings } from "./jobs/purge-recordings";
import { sweepOrphanReserves } from "./jobs/orphan-reserves";
import { consumeOnce, ensureGroup, handleEvent } from "./consumer";
const env = loadEnv(
  Type.Object({
    DATABASE_URL: Type.String({ minLength: 1 }),
    REDIS_URL: Type.String({ minLength: 1 }),
    ORPHAN_RESERVE_AFTER_SECONDS: Type.Integer({ minimum: 1, default: 1800 }),
  }),
);
const redis = createRedis(env.REDIS_URL);
const consumerId = `worker-${crypto.randomUUID()}`;
let stopping = false;
let runningJob: Promise<void> | undefined;
function jobs() {
  if (runningJob) return runningJob;
  runningJob = (async () => {
    await purgeRecordings();
    await sweepOrphanReserves(env.ORPHAN_RESERVE_AFTER_SECONDS);
  })()
    .catch(() => log("error", "Worker maintenance failed"))
    .finally(() => {
      runningJob = undefined;
    });
  return runningJob;
}
const timer = setInterval(() => void jobs(), 60000);
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, () => {
    stopping = true;
    clearInterval(timer);
  });
void jobs();
try {
  while (!stopping) {
    try {
      await ensureGroup(redis);
      await consumeOnce(redis, consumerId, handleEvent);
    } catch {
      log("warn", "Event consumer unavailable; retrying");
      await Bun.sleep(1000);
    }
  }
} finally {
  clearInterval(timer);
  await runningJob;
  closeRedis();
  await prisma.$disconnect();
}
