import { isRecord } from "../providers/http";
import { TranslationError } from "./openai-to-anthropic";
export function anthropicRequestToOpenAI(body: unknown) {
  if (!isRecord(body) || !Array.isArray(body.messages))
    throw new TranslationError("Expected Anthropic messages");
  const messages: Record<string, unknown>[] = [];
  const text = (value: unknown): string => {
    if (typeof value === "string") return value;
    if (Array.isArray(value))
      return value
        .map((block) => {
          if (
            !isRecord(block) ||
            block.type !== "text" ||
            typeof block.text !== "string"
          )
            throw new TranslationError(
              "Only text system and tool-result content is supported",
            );
          return block.text;
        })
        .join("\n");
    throw new TranslationError("Expected text content");
  };
  if (body.system !== undefined)
    messages.push({ role: "system", content: text(body.system) });
  for (const message of body.messages) {
    if (
      !isRecord(message) ||
      !["user", "assistant"].includes(String(message.role))
    )
      throw new TranslationError("Expected user or assistant message");
    if (typeof message.content === "string") {
      messages.push({ role: message.role, content: message.content });
      continue;
    }
    if (!Array.isArray(message.content))
      throw new TranslationError("Expected content blocks");
    let content: string[] = [];
    const calls: unknown[] = [];
    const flush = () => {
      if (content.length || calls.length) {
        messages.push({
          role: message.role,
          content: content.join("\n") || null,
          ...(calls.length ? { tool_calls: [...calls] } : {}),
        });
        content = [];
        calls.length = 0;
      }
    };
    for (const block of message.content) {
      if (!isRecord(block)) throw new TranslationError("Invalid content block");
      if (block.type === "text" && typeof block.text === "string")
        content.push(block.text);
      else if (
        block.type === "tool_use" &&
        message.role === "assistant" &&
        typeof block.id === "string" &&
        typeof block.name === "string"
      )
        calls.push({
          id: block.id,
          type: "function",
          function: {
            name: block.name,
            arguments: JSON.stringify(block.input ?? {}),
          },
        });
      else if (
        block.type === "tool_result" &&
        message.role === "user" &&
        typeof block.tool_use_id === "string"
      ) {
        flush();
        messages.push({
          role: "tool",
          tool_call_id: block.tool_use_id,
          content: text(block.content),
        });
      } else throw new TranslationError("Unsupported Anthropic content block");
    }
    flush();
  }
  const tools =
    body.tools === undefined
      ? undefined
      : Array.isArray(body.tools)
        ? body.tools.map((tool) => {
            if (
              !isRecord(tool) ||
              typeof tool.name !== "string" ||
              !isRecord(tool.input_schema)
            )
              throw new TranslationError("Expected custom tool schema");
            return {
              type: "function",
              function: {
                name: tool.name,
                description: tool.description,
                parameters: tool.input_schema,
              },
            };
          })
        : (() => {
            throw new TranslationError("Expected tools array");
          })();
  if (body.thinking !== undefined)
    throw new TranslationError("Thinking translation is unsupported");
  return {
    model: body.model,
    messages,
    stream: body.stream === true,
    stream_options: { include_usage: true },
    ...(tools ? { tools } : {}),
    ...(body.max_tokens !== undefined ? { max_tokens: body.max_tokens } : {}),
    ...(body.temperature !== undefined
      ? { temperature: body.temperature }
      : {}),
    ...(body.top_p !== undefined ? { top_p: body.top_p } : {}),
    ...(body.stop_sequences !== undefined ? { stop: body.stop_sequences } : {}),
  };
}
