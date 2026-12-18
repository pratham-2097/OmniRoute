import { OpenAICompatibleAdapter } from "./openai-compatible";
import type { ProviderKind } from "db";
import type {
  GatewayRequest,
  UpstreamTarget,
  Timeouts,
  AdapterResult,
} from "./types";
import { anthropicRequestToOpenAI } from "../translate/anthropic-request-to-openai";
import { openAIStreamToAnthropic } from "../translate/openai-stream-to-anthropic";
import { isRecord } from "./http";
export class AnthropicFormatAdapter extends OpenAICompatibleAdapter {
  override supports(format: string): boolean {
    return format === "ANTHROPIC_MESSAGES";
  }
  override async send(
    req: GatewayRequest,
    target: UpstreamTarget,
    timeouts: Timeouts,
  ): Promise<AdapterResult> {
    const json = anthropicRequestToOpenAI(req.json);
    const result = await super.send(
      { ...req, json, clientFormat: "OPENAI_CHAT" },
      target,
      timeouts,
    );
    if (result.kind === "translated")
      return {
        ...result,
        response: new Response(
          openAIStreamToAnthropic(
            result.response.body!,
            req.requestId,
            target.upstreamModelId,
          ),
          { status: result.response.status, headers: result.response.headers },
        ),
      };
    if (
      result.kind === "json" &&
      isRecord(result.body) &&
      Array.isArray(result.body.choices)
    ) {
      const choice = result.body.choices[0],
        content: unknown[] = [];
      if (isRecord(choice) && isRecord(choice.message)) {
        if (typeof choice.message.content === "string")
          content.push({ type: "text", text: choice.message.content });
        if (Array.isArray(choice.message.tool_calls))
          for (const tool of choice.message.tool_calls)
            if (
              isRecord(tool) &&
              isRecord(tool.function) &&
              typeof tool.function.arguments === "string"
            )
              content.push({
                type: "tool_use",
                id: tool.id,
                name: tool.function.name,
                input: JSON.parse(tool.function.arguments),
              });
      }
      return {
        ...result,
        body: {
          id: req.requestId,
          type: "message",
          role: "assistant",
          model: target.upstreamModelId,
          content,
          stop_reason:
            isRecord(choice) && choice.finish_reason === "tool_calls"
              ? "tool_use"
              : isRecord(choice) && choice.finish_reason === "length"
                ? "max_tokens"
                : "end_turn",
          stop_sequence: null,
          usage: {
            input_tokens: result.usage.inputTokens,
            output_tokens: result.usage.outputTokens,
          },
        },
      };
    }
    return result;
  }
}
