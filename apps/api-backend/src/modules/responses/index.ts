import { Elysia } from "elysia";
import { authPlugin } from "../../lib/auth";
import { ChatService } from "../chat/service";
import { isRecord } from "../../providers/http";
import { openAiError } from "shared";
export const app = new Elysia({ prefix: "/v1/responses" }).use(authPlugin).post(
  "/",
  async ({ request, requestId, user, apiKey }) => {
    const bytes = await request.arrayBuffer();
    let json: unknown;
    try {
      json = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return openAiError(400, "invalid_request", "Expected JSON");
    }
    if (!isRecord(json) || typeof json.model !== "string" || !("input" in json))
      return openAiError(400, "invalid_request", "Expected model and input");
    if (json.previous_response_id)
      return openAiError(
        400,
        "invalid_request",
        "Stateful Responses require credential affinity; send full input without previous_response_id",
      );
    return ChatService.complete(
      json as { model: string; stream?: boolean },
      request,
      bytes,
      requestId,
      user.id,
      apiKey.id,
      "responses",
    );
  },
  { parse: "none" },
);
