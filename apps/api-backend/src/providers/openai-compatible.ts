import type { ApiFormat, ProviderKind } from "db";
import type {
  AdapterResult,
  GatewayRequest,
  NormalizedUsage,
  ProviderAdapter,
  Timeouts,
  UpstreamTarget,
} from "./types";
import { SSEParser } from "../stream/sse";
import {
  isRecord,
  jsonObject,
  upstreamHeaders,
  clientHeaders,
  upstreamFetch,
  classify,
} from "./http";
const tokens = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
export class OpenAICompatibleAdapter implements ProviderAdapter {
  readonly nativeFormat = "OPENAI_CHAT" as const;
  constructor(readonly kind: ProviderKind = "OPENAI") {}
  supports(format: ApiFormat): boolean {
    return format === "OPENAI_CHAT";
  }
  classify(status: number, _headers: Headers) {
    return classify(status);
  }
  usageFromJson(body: unknown): NormalizedUsage | null {
    if (!isRecord(body) || !isRecord(body.usage)) return null;
    const usage = body.usage;
    const prompt = tokens(usage.prompt_tokens);
    const output = tokens(usage.completion_tokens);
    if (prompt === null || output === null) return null;
    const cached = isRecord(usage.prompt_tokens_details)
      ? (tokens(usage.prompt_tokens_details.cached_tokens) ?? 0)
      : 0;
    const reasoning = isRecord(usage.completion_tokens_details)
      ? (tokens(usage.completion_tokens_details.reasoning_tokens) ?? 0)
      : 0;
    if (cached > prompt) return null;
    return {
      inputTokens: prompt - cached,
      outputTokens: output,
      cacheReadTokens: cached,
      cacheWriteTokens: 0,
      reasoningTokens: reasoning,
      estimated: false,
    };
  }
  usageFromEvent(event: { data: string }) {
    return this.usageFromJson(jsonObject(event.data));
  }
  async send(
    req: GatewayRequest,
    target: UpstreamTarget,
    timeouts: Timeouts,
  ): Promise<AdapterResult> {
    if (!isRecord(req.json)) throw new Error("Invalid request object");
    const headers = upstreamHeaders(req.headers);
    if (!target.local)
      headers.set("authorization", `Bearer ${target.credential.secret}`);
    const body: Record<string, unknown> = {
      ...req.json,
      model: target.upstreamModelId,
    };
    const options = isRecord(body.stream_options) ? body.stream_options : {};
    const keepUsage = options.include_usage === true;
    if (req.stream) body.stream_options = { ...options, include_usage: true };
    const upstream = await upstreamFetch(
      `${target.baseUrl.replace(/\/$/, "")}/chat/completions`,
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
    const estimate = (outputBytes: number): NormalizedUsage => ({
      inputTokens: Math.ceil(req.rawBody.byteLength / 3),
      outputTokens: Math.ceil(outputBytes / 4),
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      estimated: true,
    });
    if (!req.stream) {
      const value: unknown = await upstream.json();
      return {
        kind: "json",
        status: upstream.status,
        headers: responseHeaders,
        body: value,
        usage:
          this.usageFromJson(value) ??
          estimate(new TextEncoder().encode(JSON.stringify(value)).length),
      };
    }
    if (!upstream.body) throw new Error("Missing upstream stream");
    const parser = new SSEParser();
    const encoder = new TextEncoder();
    let seen: NormalizedUsage | null = null;
    let bytes = 0;
    let finish!: (usage: NormalizedUsage) => void;
    const usage = new Promise<NormalizedUsage>((resolve) => {
      finish = resolve;
    });
    const emit = (
      chunk: Uint8Array,
      controller: TransformStreamDefaultController<Uint8Array>,
      final = false,
    ) => {
      for (const frame of parser.push(chunk, final)) {
        const value = jsonObject(frame.data);
        const found = this.usageFromJson(value);
        if (found) seen = found;
        if (value && Array.isArray(value.choices))
          for (const choice of value.choices) {
            if (isRecord(choice) && isRecord(choice.delta)) {
              bytes += encoder.encode(JSON.stringify(choice.delta)).length;
            }
          }
        const usageOnly =
          found &&
          value &&
          Array.isArray(value.choices) &&
          value.choices.length === 0;
        if (!usageOnly || keepUsage)
          controller.enqueue(encoder.encode(frame.raw));
      }
    };
    const transformed = upstream.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform: (chunk, controller) => emit(chunk, controller),
        flush: (controller) => emit(new Uint8Array(), controller, true),
      }),
    );
    const reader = transformed.getReader();
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const result = await reader.read();
          if (result.done) {
            finish(seen ?? estimate(bytes));
            controller.close();
            reader.releaseLock();
          } else controller.enqueue(result.value);
        } catch (error) {
          finish(seen ?? estimate(bytes));
          controller.error(error);
        }
      },
      async cancel(reason) {
        finish(seen ?? estimate(bytes));
        await reader.cancel(reason);
      },
    });

    return {
      kind: "translated",
      response: new Response(stream, {
        status: upstream.status,
        headers: responseHeaders,
      }),
      usage,
    };
  }
}
