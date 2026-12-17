import { openAiError } from "shared";
import { upstreamHeaders } from "../../providers/http";
import type { GatewayRequest } from "../../providers/types";
import { route } from "../../routing/router";
import type { ChatModel } from "./models";
export abstract class ChatService {
  static async complete(
    body: ChatModel.Body,
    request: Request,
    rawBody: ArrayBuffer,
    requestId: string,
  ): Promise<Response> {
    const req: GatewayRequest = {
      requestId,
      endpoint: "/v1/chat/completions",
      clientFormat: "OPENAI_CHAT",
      rawBody,
      json: body,
      headers: upstreamHeaders(request.headers),
      stream: body.stream === true,
      signal: request.signal,
    };
    try {
      return (await route(req)).response;
    } catch {
      return openAiError(
        503,
        "gateway_unavailable",
        "Gateway routing is unavailable",
      );
    }
  }
}
