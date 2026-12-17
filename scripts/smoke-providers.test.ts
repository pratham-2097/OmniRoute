import { expect, test } from "bun:test";
import { mockUpstream } from "../packages/testkit/src/mock-upstream";

test("manual smoke makes four authenticated calls and returns failure without printing secrets", async () => {
  const mock = mockUpstream([
    Response.json({}),
    Response.json({}),
    new Response("fixture private upstream error", { status: 503 }),
    Response.json({}),
  ]);
  try {
    const child = Bun.spawn(
      [
        process.execPath,
        "run",
        new URL("./smoke-providers.ts", import.meta.url).pathname,
      ],
      {
        env: {
          ...process.env,
          OMNIROUTE_SMOKE_URL: mock.url,
          OMNIROUTE_SMOKE_API_KEY: "fixture-secret",
          OMNIROUTE_SMOKE_MODELS: JSON.stringify({
            openai: "fixture/a",
            anthropic: "fixture/b",
            gemini: "fixture/c",
            mistral: "fixture/d",
          }),
        },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const output = await new Response(child.stdout).text();
    expect(await child.exited).toBe(1);
    expect(mock.requests).toHaveLength(4);
    expect(
      mock.requests.every(
        (row) =>
          row.path === "/v1/chat/completions" &&
          row.headers.get("authorization") === "Bearer fixture-secret",
      ),
    ).toBe(true);
    expect(output).toContain("gemini: HTTP 503");
    expect(output).not.toContain("fixture-secret");
    expect(output).not.toContain("private upstream error");
  } finally {
    mock.stop();
  }
});
