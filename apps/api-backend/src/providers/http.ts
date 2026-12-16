import type { GatewayRequest, Timeouts } from "./types";
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export function jsonObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}
const hop = new Set([
  "connection",
  "keep-alive",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
  "cookie",
]);
export function upstreamHeaders(inbound: Headers): Headers {
  const headers = new Headers(inbound);
  const extra =
    inbound
      .get("connection")
      ?.split(",")
      .map((value) => value.trim().toLowerCase()) ?? [];
  for (const name of [...headers.keys()])
    if (
      hop.has(name) ||
      extra.includes(name) ||
      name.startsWith("proxy-") ||
      name.startsWith("x-omniroute-") ||
      name === "authorization" ||
      name === "x-api-key" ||
      name === "content-length"
    )
      headers.delete(name);
  headers.set("accept-encoding", "identity");
  headers.set("content-type", "application/json");
  return headers;
}
export function clientHeaders(upstream: Headers): Headers {
  const headers = new Headers(upstream);
  const extra =
    upstream
      .get("connection")
      ?.split(",")
      .map((value) => value.trim().toLowerCase()) ?? [];
  for (const name of [...headers.keys()])
    if (
      hop.has(name) ||
      extra.includes(name) ||
      name.startsWith("proxy-") ||
      ["content-encoding", "content-length", "set-cookie"].includes(name)
    )
      headers.delete(name);
  return headers;
}
export async function upstreamFetch(
  url: string,
  req: GatewayRequest,
  headers: Headers,
  body: string | ArrayBuffer,
  timeouts: Timeouts,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new Error("Upstream headers timed out")),
    timeouts.firstByteMs,
  );
  try {
    return await fetch(url, {
      method: "POST",
      headers,
      body,
      redirect: "error",
      signal: AbortSignal.any([
        req.signal,
        controller.signal,
        AbortSignal.timeout(timeouts.totalMs),
      ]),
    });
  } finally {
    clearTimeout(timer);
  }
}
export function classify(status: number): "fallback" | "fatal" {
  return status === 408 || status === 409 || status === 429 || status >= 500
    ? "fallback"
    : "fatal";
}
