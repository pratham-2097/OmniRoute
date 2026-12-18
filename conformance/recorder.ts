import { mkdir, writeFile } from "node:fs/promises";
import {
  trackBackground,
  log,
  loadEnv,
  conformanceEnvSchema,
} from "../packages/shared/src";
import type { GatewayRequest } from "../apps/api-backend/src/providers/types";
export function assertRecorderConfig(env = process.env) {
  const config = loadEnv(conformanceEnvSchema, env);
  if (config.CONFORMANCE_RECORD_DIR && config.NODE_ENV === "production")
    throw Error("Conformance recording refuses production");
}
export function scrubHeaders(headers: Headers) {
  return Object.fromEntries(
    [...headers].filter(
      ([name]) => !/authorization|cookie|api[-_]key|token|secret/i.test(name),
    ),
  );
}
export function scrubBody(text: string) {
  return text.replace(
    /\b(?:sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{12,}|AKIA[A-Z0-9]{16})\b/g,
    "REDACTED_SECRET",
  );
}
export async function writeFixture(
  directory: string,
  req: GatewayRequest,
  response: { status: number; headers: Headers; body: string },
) {
  assertRecorderConfig();
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const requestBody = scrubBody(new TextDecoder().decode(req.rawBody));
  const fixture = {
    name: "recorded-" + crypto.randomUUID(),
    client: (req.client ?? "SDK").toLowerCase().replace("_", "-"),
    endpoint: req.endpoint,
    request: {
      headers: scrubHeaders(req.headers),
      bodyBase64: Buffer.from(requestBody).toString("base64"),
    },
    upstream: {
      status: response.status,
      headers: scrubHeaders(response.headers),
      bodyBase64: Buffer.from(scrubBody(response.body)).toString("base64"),
    },
    expect: { status: response.status },
  };
  await writeFile(
    directory + "/" + fixture.name + ".json",
    JSON.stringify(fixture, null, 2) + "\n",
    { mode: 0o600, flag: "wx" },
  );
}
export function recordUpstream(req: GatewayRequest, response: Response) {
  const directory = loadEnv(conformanceEnvSchema).CONFORMANCE_RECORD_DIR;
  if (!directory) return response;
  assertRecorderConfig();
  const [client, copy] = response.body ? response.body.tee() : [null, null];
  void trackBackground(
    (async () =>
      writeFixture(directory, req, {
        status: response.status,
        headers: response.headers,
        body: copy ? await new Response(copy).text() : "",
      }))(),
  ).catch(() => log("warn", "Conformance fixture recording failed"));
  return new Response(client, {
    status: response.status,
    headers: response.headers,
  });
}
