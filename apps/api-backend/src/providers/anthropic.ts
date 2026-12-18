import { tapUsage } from "../stream/tap";
import { assertNoBodyMutation } from "../protocol/rules";
import type { ApiFormat } from "db";
import type {
  AdapterResult,
  GatewayRequest,
  NormalizedUsage,
  ProviderAdapter,
  Timeouts,
  UpstreamTarget,
} from "./types";
import {
  toAnthropic,
  TranslationError,
} from "../translate/openai-to-anthropic";
import {
  anthropicUsage,
  anthropicStream,
  fromAnthropic,
} from "../translate/anthropic-to-openai";
import {
  classify,
  clientHeaders,
  isRecord,
  jsonObject,
  upstreamFetch,
  upstreamHeaders,
} from "./http";
import { loadEnv, gatewayEnvSchema } from "shared";
export class AnthropicAdapter implements ProviderAdapter {
  readonly kind = "ANTHROPIC" as const;
  readonly nativeFormat = "ANTHROPIC_MESSAGES" as const;
  supports(format: ApiFormat) {
    return format === "OPENAI_CHAT" || format === "ANTHROPIC_MESSAGES";
  }
  classify(status: number, _headers: Headers) {
    return classify(status);
  }
  usageFromJson(body: unknown): NormalizedUsage | null {
    if (!isRecord(body)) return null;
    const parsed = anthropicUsage(body.usage);
    if (parsed.inputTokens === undefined || parsed.outputTokens === undefined)
      return null;
    return {
      inputTokens: parsed.inputTokens,
      outputTokens: parsed.outputTokens,
      cacheReadTokens: parsed.cacheReadTokens ?? 0,
      cacheWriteTokens: parsed.cacheWriteTokens ?? 0,
      reasoningTokens: 0,
      estimated: false,
    };
  }
  usageFromEvent(frame: {
    event?: string;
    data: string;
  }): Partial<NormalizedUsage> | null {
    const event = jsonObject(frame.data);
    if (!event) return null;
    if (event.type === "message_start" && isRecord(event.message))
      return anthropicUsage(event.message.usage);
    if (event.type === "message_delta") return anthropicUsage(event.usage);
    return null;
  }
  async send(
    req: GatewayRequest,
    target: UpstreamTarget,
    timeouts: Timeouts,
  ): Promise<AdapterResult> {
    if (req.clientFormat === "ANTHROPIC_MESSAGES") {
      await assertNoBodyMutation(req.rawBody, req.rawBody);
      const headers = upstreamHeaders(req.headers);
      headers.set("x-api-key", target.credential.secret);
      const upstream = await upstreamFetch(
        target.baseUrl.replace(/\/$/, "") + req.endpoint,
        req,
        headers,
        req.rawBody,
        timeouts,
      );
      const responseHeaders = clientHeaders(upstream.headers);
      if (!upstream.ok || !upstream.body)
        return {
          kind: "passthrough",
          response: new Response(upstream.body, {
            status: upstream.status,
            headers: responseHeaders,
          }),
        };
      const [client, copy] = upstream.body.tee();
      const usage = req.stream
        ? tapUsage(copy, this)
        : new Response(copy)
            .json()
            .then(
              (json) =>
                this.usageFromJson(json) ?? {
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
          headers: responseHeaders,
        }),
        usage,
      };
    }
    const env = loadEnv(gatewayEnvSchema);
    const body = toAnthropic(
      req.json,
      target.upstreamModelId,
      env.ANTHROPIC_DEFAULT_MAX_TOKENS,
    );
    const headers = upstreamHeaders(req.headers);
    headers.set("x-api-key", target.credential.secret);
    headers.set("anthropic-version", "2023-06-01");
    const upstream = await upstreamFetch(
      `${target.baseUrl.replace(/\/$/, "")}/v1/messages`,
      req,
      headers,
      JSON.stringify(body),
      timeouts,
    );
    const responseHeaders = clientHeaders(upstream.headers);
    if (!upstream.ok)
      return {
        kind: "passthrough",
        response: new Response(upstream.body, {
          status: upstream.status,
          headers: responseHeaders,
        }),
      };
    if (req.stream) {
      if (!upstream.body) throw new Error("Missing Anthropic stream");
      const options =
        isRecord(req.json) && isRecord(req.json.stream_options)
          ? req.json.stream_options
          : {};
      const translated = anthropicStream(upstream.body, {
        requestId: req.requestId,
        model: target.upstreamModelId,
        includeUsage: options.include_usage === true,
        inputEstimate: Math.ceil(req.rawBody.byteLength / 3),
      });
      responseHeaders.set("content-type", "text/event-stream");
      return {
        kind: "translated",
        response: new Response(translated.body, {
          status: upstream.status,
          headers: responseHeaders,
        }),
        usage: translated.usage,
      };
    }
    const json: unknown = await upstream.json();
    const usage = this.usageFromJson(json) ?? {
      inputTokens: Math.ceil(req.rawBody.byteLength / 3),
      outputTokens: Math.ceil(
        new TextEncoder().encode(JSON.stringify(json)).length / 4,
      ),
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      estimated: true,
    };
    return {
      kind: "json",
      status: upstream.status,
      headers: responseHeaders,
      body: fromAnthropic(json, usage, target.upstreamModelId, req.requestId),
      usage,
    };
  }
}
