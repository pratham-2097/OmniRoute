import { isRecord } from "../providers/http";
export class TranslationError extends Error {}
function fail(message: string): never {
  throw new TranslationError(message);
}
function textBlocks(content: unknown): Record<string, unknown>[] {
  if (typeof content === "string")
    return content ? [{ type: "text", text: content }] : [];
  if (content === null || content === undefined) return [];
  if (!Array.isArray(content)) return fail("Unsupported message content");
  return content.map((block) => {
    if (
      !isRecord(block) ||
      block.type !== "text" ||
      typeof block.text !== "string"
    )
      return fail(
        "Only text message content is supported for Anthropic translation",
      );
    return { type: "text", text: block.text };
  });
}
export function toAnthropic(
  body: unknown,
  model: string,
  defaultMaxTokens: number,
): Record<string, unknown> {
  if (!isRecord(body) || !Array.isArray(body.messages))
    return fail("Expected chat messages");
  const allowed = new Set([
    "model",
    "messages",
    "stream",
    "stream_options",
    "max_tokens",
    "max_completion_tokens",
    "temperature",
    "top_p",
    "stop",
    "tools",
    "tool_choice",
    "parallel_tool_calls",
    "n",
  ]);
  for (const key of Object.keys(body))
    if (!allowed.has(key)) fail(`Unsupported chat field for Anthropic: ${key}`);
  if (body.n !== undefined && body.n !== 1)
    fail("Anthropic translation supports one completion");
  const max = body.max_tokens ?? body.max_completion_tokens ?? defaultMaxTokens;
  if (typeof max !== "number" || !Number.isSafeInteger(max) || max < 1)
    fail("max_tokens must be a positive integer");
  const system: Record<string, unknown>[] = [];
  const messages: {
    role: "user" | "assistant";
    content: Record<string, unknown>[];
  }[] = [];
  const append = (
    role: "user" | "assistant",
    content: Record<string, unknown>[],
  ) => {
    if (content.length === 0)
      fail("Empty messages are unsupported for Anthropic translation");
    const last = messages.at(-1);
    if (last?.role === role) last.content.push(...content);
    else messages.push({ role, content });
  };
  for (const message of body.messages) {
    if (!isRecord(message)) fail("Invalid chat message");
    if (message.role === "system") {
      system.push(...textBlocks(message.content));
      continue;
    }
    if (message.role === "tool") {
      if (typeof message.tool_call_id !== "string")
        fail("Tool results require tool_call_id");
      append("user", [
        {
          type: "tool_result",
          tool_use_id: message.tool_call_id,
          content:
            typeof message.content === "string"
              ? message.content
              : textBlocks(message.content),
        },
      ]);
      continue;
    }
    if (message.role !== "user" && message.role !== "assistant")
      fail("Unsupported message role");
    const content = textBlocks(message.content);
    if (message.tool_calls !== undefined) {
      if (message.role !== "assistant" || !Array.isArray(message.tool_calls))
        fail("Invalid tool calls");
      for (const tool of message.tool_calls) {
        if (
          !isRecord(tool) ||
          tool.type !== "function" ||
          typeof tool.id !== "string" ||
          !isRecord(tool.function) ||
          typeof tool.function.name !== "string" ||
          typeof tool.function.arguments !== "string"
        )
          fail("Invalid function tool call");
        let input: unknown;
        try {
          input = JSON.parse(tool.function.arguments);
        } catch {
          fail("Tool arguments must be JSON objects");
        }
        if (!isRecord(input)) fail("Tool arguments must be JSON objects");
        content.push({
          type: "tool_use",
          id: tool.id,
          name: tool.function.name,
          input,
        });
      }
    }
    append(message.role, content);
  }
  const result: Record<string, unknown> = {
    model,
    messages,
    max_tokens: max,
    stream: body.stream === true,
  };
  if (system.length) result.system = system;
  for (const key of ["temperature", "top_p"]) {
    const value = body[key];
    if (value !== undefined) {
      if (
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < 0 ||
        value > 1
      )
        fail(`${key} must be between zero and one for Anthropic`);
      result[key] = value;
    }
  }
  if (body.stop !== undefined) {
    const stops = typeof body.stop === "string" ? [body.stop] : body.stop;
    if (
      !Array.isArray(stops) ||
      stops.some((value) => typeof value !== "string")
    )
      fail("Invalid stop sequences");
    result.stop_sequences = stops;
  }
  if (body.tools !== undefined) {
    if (!Array.isArray(body.tools)) fail("Invalid tools");
    result.tools = body.tools.map((tool) => {
      if (
        !isRecord(tool) ||
        tool.type !== "function" ||
        !isRecord(tool.function) ||
        typeof tool.function.name !== "string"
      )
        fail("Only function tools are supported");
      const fn = tool.function;
      if (fn.strict === true)
        fail("Strict function tools are not supported by this translation");
      if (fn.parameters !== undefined && !isRecord(fn.parameters))
        fail("Invalid function schema");
      return {
        name: fn.name,
        ...(typeof fn.description === "string"
          ? { description: fn.description }
          : {}),
        input_schema: fn.parameters ?? { type: "object", properties: {} },
      };
    });
  }
  const choice = body.tool_choice;
  let toolChoice: Record<string, unknown> | undefined;
  if (typeof choice === "string") {
    if (!["auto", "required", "none"].includes(choice))
      fail("Unsupported tool_choice");
    toolChoice = { type: choice === "required" ? "any" : choice };
  } else if (choice !== undefined) {
    if (
      !isRecord(choice) ||
      choice.type !== "function" ||
      !isRecord(choice.function) ||
      typeof choice.function.name !== "string"
    )
      fail("Invalid tool_choice");
    toolChoice = { type: "tool", name: choice.function.name };
  }
  if (body.parallel_tool_calls === false && toolChoice?.type !== "none")
    toolChoice = {
      ...(toolChoice ?? { type: "auto" }),
      disable_parallel_tool_use: true,
    };
  if (toolChoice) result.tool_choice = toolChoice;
  return result;
}
