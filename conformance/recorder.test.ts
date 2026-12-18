import { expect, test } from "bun:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { assertRecorderConfig, writeFixture } from "./recorder";
test("recorder scrubs credential headers and fake secret patterns and refuses production", async () => {
  expect(() =>
    assertRecorderConfig({
      NODE_ENV: "production",
      CONFORMANCE_RECORD_DIR: "fixture",
    }),
  ).toThrow("production");
  const dir = await mkdtemp(tmpdir() + "/omni-recorder-");
  try {
    const body = new TextEncoder().encode(
      '{"model":"fixture","messages":[{"role":"user","content":"sk-fixturesecret123456789"}]}',
    ).buffer;
    await writeFixture(
      dir,
      {
        requestId: "fixture",
        endpoint: "/v1/messages",
        clientFormat: "ANTHROPIC_MESSAGES",
        rawBody: body,
        json: {},
        headers: new Headers({
          authorization: "Bearer fake",
          "x-api-key": "fake",
          cookie: "fake",
          "anthropic-beta": "fixture",
        }),
        stream: false,
        signal: new AbortController().signal,
      },
      {
        status: 200,
        headers: new Headers({ "set-cookie": "fake" }),
        body: "fixture",
      },
    );
    const saved = JSON.parse(
      await readFile(dir + "/" + (await readdir(dir))[0], "utf8"),
    );
    expect(saved.request.headers).toEqual({ "anthropic-beta": "fixture" });
    expect(saved.upstream.headers).toEqual({});
    expect(
      Buffer.from(saved.request.bodyBase64, "base64").toString(),
    ).not.toContain("sk-fixturesecret");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
