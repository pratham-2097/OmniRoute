import type { ProviderKind } from "db";
import { log } from "shared";
export function isAnthropicPassthrough(
  endpoint: string,
  target: { kind: ProviderKind },
) {
  return (
    target.kind === "ANTHROPIC" &&
    ["/v1/messages", "/v1/messages/count_tokens"].includes(
      endpoint.split("?")[0]!,
    )
  );
}
export async function assertNoBodyMutation(
  received: ArrayBuffer,
  sent: ArrayBuffer,
) {
  const hash = async (bytes: ArrayBuffer) =>
    Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
  if ((await hash(received)) === (await hash(sent))) return;
  if (process.env.NODE_ENV === "production")
    log("error", "Anthropic passthrough body mutation detected");
  else throw Error("Anthropic passthrough body mutation detected");
}
