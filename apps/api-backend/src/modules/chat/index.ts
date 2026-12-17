import { Elysia, ParseError, t } from "elysia";
import { openAiError } from "shared";
import { authPlugin } from "../../lib/auth";
import { ChatModel } from "./models";
import { ChatService } from "./service";
const rawBodies = new WeakMap<Request, ArrayBuffer>();
export const app = new Elysia({ prefix: "v1/chat", detail: { tags: ["chat"] } })
  .use(authPlugin)
  .onError(({ code }) => {
    if (code === "VALIDATION" || code === "PARSE")
      return openAiError(
        400,
        "invalid_request",
        "Expected a JSON chat request with model, messages and optional stream",
      );
  })
  .post(
    "/completions",
    ({ body, request, requestId, user, apiKey }) =>
      ChatService.complete(
        body,
        request,
        rawBodies.get(request)!,
        requestId,
        user.id,
        apiKey.id,
      ),
    {
      parse: async ({ request }) => {
        const bytes = await request.arrayBuffer();
        rawBodies.set(request, bytes);
        try {
          return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
        } catch {
          throw new ParseError();
        }
      },
      body: ChatModel.body,
      response: {
        200: t.Any(),
        400: ChatModel.error,
        401: ChatModel.error,
        404: ChatModel.error,
        502: ChatModel.error,
        503: ChatModel.error,
      },
    },
  );
