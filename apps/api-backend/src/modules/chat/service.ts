import { TranslationError } from "../../translate/openai-to-anthropic";
import { prisma } from "db";
import { decrypt, loadEnv, gatewayEnvSchema, openAiError } from "shared";
import { getAdapter } from "../../providers/registry";
import { upstreamHeaders } from "../../providers/http";
import type { GatewayRequest, UpstreamTarget } from "../../providers/types";
import type { ChatModel } from "./models";
export abstract class ChatService {
  static async complete(
    body: ChatModel.Body,
    request: Request,
    rawBody: ArrayBuffer,
    requestId: string,
  ): Promise<Response> {
    if (
      [...request.headers.keys()].some((name) =>
        name.startsWith("x-claude-code-"),
      ) ||
      request.headers.get("user-agent")?.startsWith("claude-cli/")
    )
      return openAiError(
        400,
        "unsupported_client",
        "Claude Code requires the native Messages endpoint",
      );
    const mappings = await prisma.modelProviderMapping.findMany({
      where: {
        enabled: true,
        model: { slug: body.model },
        provider: { enabled: true },
      },
      include: {
        provider: {
          include: {
            credentials: {
              where: { enabled: true },
              orderBy: [{ priority: "asc" }, { id: "asc" }],
            },
          },
        },
      },
      orderBy: { id: "asc" },
    });
    const mapping = mappings.find((value) =>
      getAdapter(value.provider.kind)?.supports("OPENAI_CHAT"),
    );
    if (!mapping)
      return openAiError(
        404,
        "model_not_found",
        "No enabled mapping for this model",
      );
    const credential = mapping.provider.credentials[0];
    if (!credential)
      return openAiError(
        503,
        "upstream_unavailable",
        "No enabled provider credential",
      );
    const env = loadEnv(gatewayEnvSchema);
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
      const target: UpstreamTarget = {
        mappingId: mapping.id,
        providerId: mapping.providerId,
        providerSlug: mapping.provider.slug,
        kind: mapping.provider.kind,
        baseUrl: mapping.provider.baseUrl,
        upstreamModelId: mapping.upstreamModelId,
        credential: {
          id: credential.id,
          secret: new TextDecoder().decode(await decrypt(credential)),
        },
        prices: {
          inputMicrosPerMTok: mapping.inputPriceMicrosPerMTok,
          outputMicrosPerMTok: mapping.outputPriceMicrosPerMTok,
          cacheReadMicrosPerMTok: mapping.cacheReadPriceMicrosPerMTok,
          cacheWriteMicrosPerMTok: mapping.cacheWritePriceMicrosPerMTok,
        },
      };
      const adapter = getAdapter(target.kind)!;
      const result = await adapter.send(req, target, {
        firstByteMs: env.UPSTREAM_FIRST_BYTE_TIMEOUT_MS,
        idleMs: env.UPSTREAM_IDLE_TIMEOUT_MS,
        totalMs: env.UPSTREAM_TOTAL_TIMEOUT_MS,
      });
      return result.kind === "json"
        ? Response.json(result.body, {
            status: result.status,
            headers: result.headers,
          })
        : result.response;
    } catch (error) {
      if (error instanceof TranslationError)
        return openAiError(400, "invalid_request", error.message);
      return openAiError(
        502,
        "upstream_unavailable",
        "Upstream request failed",
      );
    }
  }
}
