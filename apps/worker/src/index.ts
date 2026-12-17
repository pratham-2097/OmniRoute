import { loadEnv, log } from "shared";
import { Type } from "@sinclair/typebox";
import { purgeRecordings } from "./jobs/purge-recordings";
loadEnv(Type.Object({ DATABASE_URL: Type.String({ minLength: 1 }) }));
const purge = () =>
  purgeRecordings().catch(() => log("error", "Recording purge failed"));
void purge();
setInterval(purge, 60000);
