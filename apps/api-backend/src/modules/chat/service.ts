import { reserve, InsufficientCredits } from "../../metering/reserve";
import { settle, zeroUsage } from "../../metering/settle";
import { openAiError, costMicros, log } from "shared";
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
    userId: number,
    apiKeyId: number,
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
    const started = Date.now();
    let reserved = 0n;
    try {
      const result = await route(req, undefined, async (target) => {
        reserved += await reserve(userId, req, target);
      });
      const finish = async () => {
        const usage =
          result.response.ok && result.usage ? await result.usage : zeroUsage;
        const cost =
          result.response.ok && result.target
            ? costMicros(usage, result.target.prices)
            : 0n;
        await settle({
          request: req,
          userId,
          apiKeyId,
          reserved,
          cost,
          usage,
          target: result.target,
          httpStatus: result.response.status,
          latencyMs: Date.now() - started,
          attempts: result.attempts,
        });
        return cost;
      };
      if (!req.stream || !result.response.ok) {
        const cost = await finish();
        if (!req.stream)
          result.response.headers.set(
            "x-omniroute-cost-micros",
            cost.toString(),
          );
      } else
        void finish().catch(() =>
          log("error", "Stream settlement failed", { request_id: requestId }),
        );
      return result.response;
    } catch (error) {
      if (reserved)
        await settle({
          request: req,
          userId,
          apiKeyId,
          reserved,
          cost: 0n,
          usage: zeroUsage,
          httpStatus: error instanceof InsufficientCredits ? 402 : 503,
          latencyMs: Date.now() - started,
          attempts: 0,
        });
      return error instanceof InsufficientCredits
        ? openAiError(402, "insufficient_credits", "Insufficient credits")
        : openAiError(
            503,
            "gateway_unavailable",
            "Gateway routing is unavailable",
          );
    }
  }
}
