// Manual only: calls a configured gateway using its encrypted provider credentials.
const endpoint = process.env.OMNIROUTE_SMOKE_URL;
const apiKey = process.env.OMNIROUTE_SMOKE_API_KEY;
const models: unknown = JSON.parse(
  process.env.OMNIROUTE_SMOKE_MODELS ?? "null",
);
if (!endpoint || !apiKey || !models || typeof models !== "object")
  throw new Error(
    "Set OMNIROUTE_SMOKE_URL, OMNIROUTE_SMOKE_API_KEY and OMNIROUTE_SMOKE_MODELS (JSON object of provider to model slug)",
  );
for (const provider of ["openai", "anthropic", "gemini", "mistral"]) {
  const model = (models as Record<string, unknown>)[provider];
  if (typeof model !== "string" || !model)
    throw new Error(`Missing model for ${provider}`);
}
let failed = false;
for (const provider of ["openai", "anthropic", "gemini", "mistral"]) {
  const model = (models as Record<string, string>)[provider]!;
  try {
    const result = await fetch(new URL("/v1/chat/completions", endpoint), {
      method: "POST",
      signal: AbortSignal.timeout(30000),
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: 16,
        messages: [{ role: "user", content: "Reply with OK." }],
      }),
    });
    await result.arrayBuffer();
    process.stdout.write(
      `${provider}: HTTP ${result.status}; request=${result.headers.get("x-omniroute-request-id") ?? "unknown"}; costMicros=${result.headers.get("x-omniroute-cost-micros") ?? "unknown"}\n`,
    );
    failed ||= !result.ok;
  } catch {
    process.stdout.write(`${provider}: request failed\n`);
    failed = true;
  }
}
if (failed) process.exitCode = 1;
export {};
