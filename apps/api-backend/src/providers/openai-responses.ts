import type {
  ProviderAdapter,
  GatewayRequest,
  UpstreamTarget,
  Timeouts,
  NormalizedUsage,
  AdapterResult,
} from "./types";
import {
  isRecord,
  upstreamHeaders,
  clientHeaders,
  upstreamFetch,
  classify,
  jsonObject,
} from "./http";
import { tapUsage } from "../stream/tap";
export class OpenAIResponsesAdapter implements ProviderAdapter {
  readonly kind = "OPENAI" as const;
  readonly nativeFormat = "OPENAI_RESPONSES" as const;
  supports(format: string) {
    return format === "OPENAI_RESPONSES";
  }
  classify(status: number) {
    return classify(status);
  }
  usageFromJson(body: unknown): NormalizedUsage | null {
    if (!isRecord(body) || !isRecord(body.usage)) return null;
    const u = body.usage;
    if (
      typeof u.input_tokens !== "number" ||
      typeof u.output_tokens !== "number"
    )
      return null;
    const cached =
      isRecord(u.input_tokens_details) &&
      typeof u.input_tokens_details.cached_tokens === "number"
        ? u.input_tokens_details.cached_tokens
        : 0;
    return {
      inputTokens: Math.max(0, u.input_tokens - cached),
      outputTokens: u.output_tokens,
      cacheReadTokens: cached,
      cacheWriteTokens: 0,
      reasoningTokens:
        isRecord(u.output_tokens_details) &&
        typeof u.output_tokens_details.reasoning_tokens === "number"
          ? u.output_tokens_details.reasoning_tokens
          : 0,
      estimated: false,
    };
  }
  usageFromEvent(event: { data: string }) {
    const data = jsonObject(event.data);
    return data?.type === "response.completed"
      ? this.usageFromJson(data.response)
      : null;
  }
  async send(
    req: GatewayRequest,
    target: UpstreamTarget,
    timeouts: Timeouts,
  ): Promise<AdapterResult> {
    const headers = upstreamHeaders(req.headers);
    headers.set("authorization", "Bearer " + target.credential.secret);
    const upstream = await upstreamFetch(
      target.baseUrl.replace(/\/$/, "") + "/responses",
      req,
      headers,
      isRecord(req.json) && req.json.model !== target.upstreamModelId
        ? JSON.stringify({ ...req.json, model: target.upstreamModelId })
        : req.rawBody,
      timeouts,
    );
    const safe = clientHeaders(upstream.headers);
    if (!upstream.ok || !upstream.body)
      return {
        kind: "passthrough",
        response: new Response(upstream.body, {
          status: upstream.status,
          headers: safe,
        }),
      };
    const [client, copy] = upstream.body.tee();
    const usage = req.stream
      ? tapUsage(copy, this)
      : new Response(copy).json().then(
          (body) =>
            this.usageFromJson(body) ?? {
              inputTokens: 0,
              outputTokens: 0,
              cacheReadTokens: 0,
              cacheWriteTokens: 0,
              reasoningTokens: 0,
              estimated: true,
            },
        );
    return {
      kind: "translated",
      response: new Response(client, {
        status: upstream.status,
        headers: safe,
      }),
      usage,
    };
  }
}
