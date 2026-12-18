import { MessagesService } from "./service";
import { Elysia } from "elysia";
import { authPlugin } from "../../lib/auth";
import { ChatService } from "../chat/service";
import { isRecord } from "../../providers/http";
import { anthropicError } from "shared";
const handleMessages = async ({
  request,
  requestId,
  user,
  apiKey,
}: {
  request: Request;
  requestId: string;
  user: { id: number };
  apiKey: { id: number };
}) => {
  const bytes = await request.arrayBuffer();
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return anthropicError(400, "invalid_request_error", "Expected JSON");
  }
  if (
    !isRecord(json) ||
    typeof json.model !== "string" ||
    !Array.isArray(json.messages)
  )
    return anthropicError(
      400,
      "invalid_request_error",
      "Expected model and messages",
    );
  return MessagesService.formatError(
    await ChatService.complete(
      json as { model: string; messages: unknown[]; stream?: boolean },
      request,
      bytes,
      requestId,
      user.id,
      apiKey.id,
      new URL(request.url).pathname.endsWith("/count_tokens")
        ? "count_tokens"
        : "messages",
    ),
  );
};
export const app = new Elysia({ prefix: "/v1/messages" })
  .use(authPlugin)
  .post("/", handleMessages, { parse: "none" })
  .post("/count_tokens", handleMessages, { parse: "none" });
