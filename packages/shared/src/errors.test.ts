import { expect, test } from "bun:test";
import { openAiError, anthropicError } from "./errors";
test("gateway errors preserve status and endpoint-specific JSON shapes", async () => {
  const openai = openAiError(401, "invalid_api_key", "Invalid key");
  expect(openai.status).toBe(401);
  expect(await openai.json()).toEqual({
    omniroute: { docs: "docs/errors.md#invalid_api_key" },
    error: {
      message: "Invalid key",
      type: "gateway_error",
      code: "invalid_api_key",
    },
  });
  const anthropic = anthropicError(403, "permission_error", "Blocked");
  expect(anthropic.status).toBe(403);
  expect(await anthropic.json()).toEqual({
    type: "error",
    error: { type: "permission_error", message: "Blocked" },
  });
});
