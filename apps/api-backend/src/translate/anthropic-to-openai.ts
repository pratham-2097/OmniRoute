import { isRecord, jsonObject } from "../providers/http";
import { readSSE } from "../stream/sse";
import type { NormalizedUsage } from "../providers/types";
export function finishReason(value: unknown): string {
  switch (value) {
    case "end_turn":
    case "stop_sequence":
      return "stop";
    case "max_tokens":
      return "length";
    case "tool_use":
      return "tool_calls";
    default:
      throw new Error("Unsupported Anthropic stop reason");
  }
}
export function anthropicUsage(value: unknown): Partial<NormalizedUsage> {
  if (!isRecord(value)) return {};
  const result: Partial<NormalizedUsage> = {};
  for (const [source, target] of [
    ["input_tokens", "inputTokens"],
    ["output_tokens", "outputTokens"],
    ["cache_read_input_tokens", "cacheReadTokens"],
    ["cache_creation_input_tokens", "cacheWriteTokens"],
  ] as const) {
    const count = value[source];
    if (typeof count === "number" && Number.isSafeInteger(count) && count >= 0)
      result[target] = count;
  }
  return result;
}
export function openAIUsage(usage: NormalizedUsage) {
  const prompt =
    usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
  return {
    prompt_tokens: prompt,
    completion_tokens: usage.outputTokens,
    total_tokens: prompt + usage.outputTokens,
    prompt_tokens_details: {
      cached_tokens: usage.cacheReadTokens,
      cache_creation_tokens: usage.cacheWriteTokens,
    },
  };
}
export function fromAnthropic(
  body: unknown,
  usage: NormalizedUsage,
  fallbackModel: string,
  requestId: string,
): Record<string, unknown> {
  if (!isRecord(body) || !Array.isArray(body.content))
    throw new Error("Invalid Anthropic response");
  const texts: string[] = [];
  const tools: Record<string, unknown>[] = [];
  for (const block of body.content) {
    if (!isRecord(block)) throw new Error("Invalid Anthropic content");
    if (block.type === "text" && typeof block.text === "string")
      texts.push(block.text);
    else if (
      block.type === "tool_use" &&
      typeof block.id === "string" &&
      typeof block.name === "string" &&
      isRecord(block.input)
    )
      tools.push({
        id: block.id,
        type: "function",
        function: { name: block.name, arguments: JSON.stringify(block.input) },
      });
    else throw new Error("Unsupported Anthropic response content");
  }
  return {
    id: typeof body.id === "string" ? body.id : `chatcmpl-${requestId}`,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: typeof body.model === "string" ? body.model : fallbackModel,
    choices: [
      {
        index: 0,
        message: {
          role: "assistant",
          content: texts.length ? texts.join("") : null,
          ...(tools.length ? { tool_calls: tools } : {}),
        },
        finish_reason: finishReason(body.stop_reason),
      },
    ],
    usage: openAIUsage(usage),
  };
}
export function anthropicStream(
  upstream: ReadableStream<Uint8Array>,
  options: {
    requestId: string;
    model: string;
    includeUsage: boolean;
    inputEstimate: number;
  },
): { body: ReadableStream<Uint8Array>; usage: Promise<NormalizedUsage> } {
  const encoder = new TextEncoder();
  let id = `chatcmpl-${options.requestId}`;
  let model = options.model;
  const created = Math.floor(Date.now() / 1000);
  let usage: NormalizedUsage = {
    inputTokens: options.inputEstimate,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    estimated: true,
  };
  let done = false,
    inputSeen = false,
    outputSeen = false,
    outputBytes = 0;
  let resolve!: (usage: NormalizedUsage) => void;
  const promise = new Promise<NormalizedUsage>((value) => {
    resolve = value;
  });
  const chunk = (delta: unknown, finish: string | null = null) =>
    encoder.encode(
      `data: ${JSON.stringify({ id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`,
    );
  async function* generate() {
    const tools = new Map<number, number>();
    let nextTool = 0;
    try {
      for await (const frame of readSSE(upstream)) {
        const event = jsonObject(frame.data);
        if (!event) continue;
        const type = event.type ?? frame.event;
        if (type === "message_start") {
          if (!isRecord(event.message))
            throw new Error("Invalid message_start");
          if (typeof event.message.id === "string") id = event.message.id;
          if (typeof event.message.model === "string")
            model = event.message.model;
          const start = anthropicUsage(event.message.usage);
          inputSeen = start.inputTokens !== undefined;
          usage = { ...usage, ...start };
          yield chunk({ role: "assistant", content: "" });
        } else if (type === "content_block_start") {
          const block = event.content_block;
          if (!isRecord(block) || typeof event.index !== "number")
            throw new Error("Invalid content block");
          if (block.type === "tool_use") {
            if (typeof block.id !== "string" || typeof block.name !== "string")
              throw new Error("Invalid tool block");
            const index = nextTool++;
            tools.set(event.index, index);
            const args =
              isRecord(block.input) && Object.keys(block.input).length
                ? JSON.stringify(block.input)
                : "";
            outputBytes += encoder.encode(args).length;
            yield chunk({
              tool_calls: [
                {
                  index,
                  id: block.id,
                  type: "function",
                  function: { name: block.name, arguments: args },
                },
              ],
            });
          } else if (block.type === "text") {
            if (typeof block.text === "string" && block.text) {
              outputBytes += encoder.encode(block.text).length;
              yield chunk({ content: block.text });
            }
          } else throw new Error("Unsupported Anthropic stream block");
        } else if (type === "content_block_delta") {
          if (!isRecord(event.delta)) throw new Error("Invalid content delta");
          if (
            event.delta.type === "text_delta" &&
            typeof event.delta.text === "string"
          ) {
            outputBytes += encoder.encode(event.delta.text).length;
            yield chunk({ content: event.delta.text });
          } else if (
            event.delta.type === "input_json_delta" &&
            typeof event.delta.partial_json === "string"
          ) {
            const index =
              typeof event.index === "number"
                ? tools.get(event.index)
                : undefined;
            if (index === undefined)
              throw new Error("Tool delta before block start");
            outputBytes += encoder.encode(event.delta.partial_json).length;
            yield chunk({
              tool_calls: [
                { index, function: { arguments: event.delta.partial_json } },
              ],
            });
          } else throw new Error("Unsupported Anthropic content delta");
        } else if (type === "message_delta") {
          const delta = anthropicUsage(event.usage);
          outputSeen = delta.outputTokens !== undefined;
          usage = { ...usage, ...delta };
          if (
            isRecord(event.delta) &&
            event.delta.stop_reason !== null &&
            event.delta.stop_reason !== undefined
          )
            yield chunk({}, finishReason(event.delta.stop_reason));
        } else if (type === "message_stop") {
          done = true;
          usage.estimated = !inputSeen || !outputSeen;
          if (!outputSeen) usage.outputTokens = Math.ceil(outputBytes / 4);
          if (options.includeUsage)
            yield encoder.encode(
              `data: ${JSON.stringify({ id, object: "chat.completion.chunk", created, model, choices: [], usage: openAIUsage(usage) })}\n\n`,
            );
          yield encoder.encode("data: [DONE]\n\n");
          break;
        } else if (type === "error") throw new Error("Anthropic stream error");
      }
      if (!done) throw new Error("Anthropic stream ended before message_stop");
    } catch {
      yield encoder.encode(
        `data: ${JSON.stringify({ error: { type: "upstream_error", code: "upstream_stream_error", message: "Anthropic stream failed" } })}\n\n`,
      );
    } finally {
      if (!done || !inputSeen || !outputSeen) {
        usage.estimated = true;
        if (!outputSeen) usage.outputTokens = Math.ceil(outputBytes / 4);
      }
      resolve(usage);
    }
  }
  const iterator = generate();
  return {
    usage: promise,
    body: new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const next = await iterator.next();
          if (next.done) controller.close();
          else controller.enqueue(next.value);
        } catch (error) {
          controller.error(error);
        }
      },
      async cancel() {
        await iterator.return(undefined);
        resolve({ ...usage, estimated: !done || usage.estimated });
      },
    }),
  };
}
