import { expect, test } from "bun:test";
import { prisma } from "db";
import { decrypt } from "shared";
import { mockUpstream } from "../../../../packages/testkit/src/mock-upstream";
import {
  gatewayFixture,
  useFixtureKeys,
} from "../../../../packages/testkit/src/gateway";
import { clearCatalogCache } from "../routing/resolve-model";
import { purgeRecordings } from "../../../worker/src/jobs/purge-recordings";
useFixtureKeys();
const { app } = await import("../app");
test("recording is opt-in, encrypted, purged at TTL and history survives key deletion", async () => {
  const mock = mockUpstream([
    Response.json({
      choices: [{ message: { content: "fixture reply" } }],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    }),
    Response.json({
      choices: [{ message: { content: "fixture reply" } }],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    }),
  ]);
  try {
    const fixture = await gatewayFixture(mock.url);
    clearCatalogCache();
    const key = await prisma.apiKey.findFirstOrThrow({
      where: { userId: fixture.user.id },
    });
    const call = () =>
      app.handle(
        new Request("http://example.com/v1/chat/completions", {
          method: "POST",
          headers: {
            authorization: `Bearer ${fixture.key}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: fixture.model.slug,
            messages: [{ role: "user", content: "fixture recording prompt" }],
            max_tokens: 10,
          }),
        }),
      );
    expect((await call()).status).toBe(200);
    expect(
      await prisma.requestRecording.count({
        where: { conversation: { apiKeyId: key.id } },
      }),
    ).toBe(0);
    await prisma.apiKey.update({
      where: { id: key.id },
      data: { recordingEnabled: true },
    });
    expect((await call()).status).toBe(200);
    const row = await prisma.requestRecording.findFirstOrThrow({
      where: { conversation: { apiKeyId: key.id } },
    });
    expect(
      Buffer.from(row.ciphertext).includes(
        Buffer.from("fixture recording prompt"),
      ),
    ).toBe(false);
    expect(new TextDecoder().decode(await decrypt(row))).toContain(
      "fixture recording prompt",
    );
    expect(row.redacted).toBe(false);
    await prisma.requestRecording.update({
      where: { id: row.id },
      data: { expiresAt: new Date(0) },
    });
    expect(await purgeRecordings()).toBeGreaterThan(0);
    await prisma.apiKey.update({
      where: { id: key.id },
      data: { deleted: true },
    });
    expect(
      await prisma.conversation.count({ where: { apiKeyId: key.id } }),
    ).toBe(2);
  } finally {
    mock.stop();
  }
}, 30000);
