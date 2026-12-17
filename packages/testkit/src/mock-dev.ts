import { sseResponse } from "./mock-upstream";
// Standalone development entry point, never a production upstream.
if (process.env.NODE_ENV === "production")
  throw new Error("Mock upstream refuses production");
Bun.serve({
  hostname: process.env.MOCK_UPSTREAM_HOST ?? "127.0.0.1",
  port: 4010,
  fetch: async (request) => {
    if (new URL(request.url).pathname === "/healthz")
      return Response.json({ status: "ok" });
    const body = (await request.json()) as { stream?: boolean };
    const usage = { prompt_tokens: 10, completion_tokens: 5 };
    if (body.stream)
      return sseResponse(
        `data: ${JSON.stringify({ choices: [{ delta: { content: "Hello from the development mock." } }] })}\n\ndata: ${JSON.stringify({ choices: [], usage })}\n\ndata: [DONE]\n\n`,
      );
    return Response.json({
      id: crypto.randomUUID(),
      object: "chat.completion",
      model: "mock/echo",
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content: "Hello from the development mock.",
          },
          finish_reason: "stop",
        },
      ],
      usage,
    });
  },
});
