import { recordUpstream } from "../../../../conformance/recorder";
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
export { upstreamHeaders, clientHeaders } from "../protocol/headers";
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
    const response = await fetch(url, {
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
    return recordUpstream(req, response);
  } finally {
    clearTimeout(timer);
  }
}
export function classify(status: number): "fallback" | "fatal" {
  return status === 408 || status === 409 || status === 429 || status >= 500
    ? "fallback"
    : "fatal";
}
