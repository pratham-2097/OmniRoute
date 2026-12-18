import { readSSE } from "../stream/sse";
import { isRecord, jsonObject } from "../providers/http";
export function openAIStreamToAnthropic(
  body: ReadableStream<Uint8Array>,
  id: string,
  model: string,
) {
  const source = (async function* () {
    yield {
      type: "message_start",
      message: {
        id,
        type: "message",
        role: "assistant",
        model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 0, output_tokens: 0 },
      },
    };
    let complete = false;
    let textOpen = false,
      output = 0,
      input = 0,
      reason = "end_turn";
    const tools = new Map<number, { id: string; name: string; args: string }>();
    for await (const frame of readSSE(body)) {
      if (frame.data === "[DONE]") complete = true;
      const data = jsonObject(frame.data);
      if (!data) continue;
      if (isRecord(data.usage)) {
        if (typeof data.usage.completion_tokens === "number")
          output = data.usage.completion_tokens;
        if (typeof data.usage.prompt_tokens === "number")
          input = data.usage.prompt_tokens;
      }
      if (!Array.isArray(data.choices)) continue;
      for (const choice of data.choices) {
        if (!isRecord(choice)) continue;
        if (typeof choice.finish_reason === "string") complete = true;
        if (choice.finish_reason === "length") reason = "max_tokens";
        if (choice.finish_reason === "tool_calls") reason = "tool_use";
        if (!isRecord(choice.delta)) continue;
        if (typeof choice.delta.content === "string" && choice.delta.content) {
          if (!textOpen) {
            yield {
              type: "content_block_start",
              index: 0,
              content_block: { type: "text", text: "" },
            };
            textOpen = true;
          }
          yield {
            type: "content_block_delta",
            index: 0,
            delta: { type: "text_delta", text: choice.delta.content },
          };
        }
        if (Array.isArray(choice.delta.tool_calls))
          for (const call of choice.delta.tool_calls) {
            if (!isRecord(call) || typeof call.index !== "number") continue;
            const tool = tools.get(call.index) ?? {
              id: "",
              name: "",
              args: "",
            };
            if (typeof call.id === "string") tool.id = call.id;
            if (isRecord(call.function)) {
              if (typeof call.function.name === "string")
                tool.name += call.function.name;
              if (typeof call.function.arguments === "string")
                tool.args += call.function.arguments;
            }
            tools.set(call.index, tool);
          }
      }
    }
    if (!complete) throw Error("Upstream stream ended before completion");
    if (textOpen) yield { type: "content_block_stop", index: 0 };
    let index = textOpen ? 1 : 0;
    for (const [, tool] of [...tools].sort(([a], [b]) => a - b)) {
      yield {
        type: "content_block_start",
        index,
        content_block: {
          type: "tool_use",
          id: tool.id,
          name: tool.name,
          input: {},
        },
      };
      yield {
        type: "content_block_delta",
        index,
        delta: { type: "input_json_delta", partial_json: tool.args },
      };
      yield { type: "content_block_stop", index };
      index++;
    }
    yield {
      type: "message_delta",
      delta: { stop_reason: reason, stop_sequence: null },
      usage: { input_tokens: input, output_tokens: output },
    };
    yield { type: "message_stop" };
  })();
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await source.next();
        if (next.done) controller.close();
        else
          controller.enqueue(
            encoder.encode(
              "event: " +
                next.value.type +
                "\ndata: " +
                JSON.stringify(next.value) +
                "\n\n",
            ),
          );
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel() {
      await source.return(undefined);
    },
  });
}
