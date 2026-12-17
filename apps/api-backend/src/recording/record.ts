import { encrypt } from "shared";
import type { GatewayRequest } from "../providers/types";
export async function recording(
  request: GatewayRequest,
  response: string,
  ttlHours: number,
) {
  const headers = Object.fromEntries(
    [...request.headers].filter(([name]) =>
      ["content-type", "anthropic-version", "anthropic-beta"].includes(name),
    ),
  );
  return {
    ...(await encrypt(
      new TextEncoder().encode(
        JSON.stringify({
          requestHeaders: headers,
          requestBody: request.json,
          responseBody: response,
        }),
      ),
    )),
    redacted: false,
    expiresAt: new Date(Date.now() + ttlHours * 3600000),
  };
}
