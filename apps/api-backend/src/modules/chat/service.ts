import { upstreamHeaders } from "../../protocol/headers";
import { detectClient } from "../../protocol/detect-client";
import { prisma } from "db";
import { recording } from "../../recording/record";
import { reserve, InsufficientCredits } from "../../metering/reserve";
import { settle, zeroUsage } from "../../metering/settle";
import { openAiError, costMicros, log, trackBackground } from "shared";

import type { GatewayRequest } from "../../providers/types";
import { route } from "../../routing/router";
export abstract class ChatService {
  static async complete(
    body: { model: string; stream?: boolean },
    request: Request,
    rawBody: ArrayBuffer,
    requestId: string,
    userId: number,
    apiKeyId: number,
    protocol: "chat" | "messages" | "count_tokens" | "responses" = "chat",
  ): Promise<Response> {
    const countTokens = protocol === "count_tokens";
    const native = protocol === "messages" || countTokens;
    const req: GatewayRequest = {
      attemptDetails: [],
      client: detectClient(request.headers),
      requestId,
      endpoint: native
        ? countTokens
          ? "/v1/messages/count_tokens"
          : "/v1/messages"
        : protocol === "responses"
          ? "/v1/responses"
          : "/v1/chat/completions",
      clientFormat: native
        ? "ANTHROPIC_MESSAGES"
        : protocol === "responses"
          ? "OPENAI_RESPONSES"
          : "OPENAI_CHAT",
      rawBody,
      json: body,
      headers: upstreamHeaders(request.headers),
      preferFree: request.headers.get("x-omniroute-prefer") === "free",
      stream: body.stream === true,
      signal: request.signal,
    };
    const started = Date.now();
    let reserved = 0n;
    try {
      const result = await route(req, undefined, async (target) => {
        if (!countTokens) reserved += await reserve(userId, req, target);
      });
      const settings = await prisma.apiKey.findUniqueOrThrow({
        where: { id: apiKeyId },
        select: { recordingEnabled: true, recordingTtlHours: true },
      });
      let captured: Promise<string | null> | undefined;
      if (settings.recordingEnabled && result.response.body) {
        const [client, copy] = result.response.body.tee();
        result.response = new Response(client, {
          status: result.response.status,
          headers: result.response.headers,
        });
        captured = new Response(copy).text().catch(() => null);
      }
      const finish = async () => {
        const usage =
          result.response.ok && result.usage ? await result.usage : zeroUsage;
        const cost =
          !countTokens && result.response.ok && result.target
            ? costMicros(usage, result.target.prices)
            : 0n;
        const transcript = captured ? await captured : null;
        await settle({
          ...(transcript !== null
            ? {
                recording: await recording(
                  req,
                  transcript,
                  settings.recordingTtlHours,
                ),
              }
            : {}),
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
        void trackBackground(finish()).catch(() =>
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
