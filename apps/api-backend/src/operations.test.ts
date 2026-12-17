import { expect, test, spyOn } from "bun:test";
import { drainServer, trackBackground } from "shared";
const { app: gateway } = await import("./app");
const { app: admin } = await import("../../primary-backend/src/app");
test("body limits enforce actual bytes, admin headers and metadata-only request logs", async () => {
  const previous = process.env.MAX_BODY_BYTES;
  process.env.MAX_BODY_BYTES = "64";
  const write = spyOn(process.stdout, "write").mockReturnValue(true);
  try {
    for (const app of [gateway, admin]) {
      const response = await app.handle(
        new Request("https://example.com/auth/sign-up", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ messages: "fixture secret".repeat(20) }),
        }),
      );
      expect(response.status).toBe(413);
      expect(response.headers.get("x-omniroute-request-id")).toMatch(
        /^[a-f0-9-]{36}$/,
      );
    }
    const response = await admin.handle(
      new Request("https://example.com/auth/me"),
    );
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    await Bun.sleep(0);
    const lines = write.mock.calls.map((call) => String(call[0]));
    expect(lines.some((line) => line.includes('"request_id"'))).toBe(true);
    expect(lines.some((line) => JSON.parse(line).status === 413)).toBe(true);
    expect(lines.join("")).not.toContain("messages");
    expect(lines.join("")).not.toContain("fixture secret");
  } finally {
    write.mockRestore();
    if (previous === undefined) delete process.env.MAX_BODY_BYTES;
    else process.env.MAX_BODY_BYTES = previous;
  }
});
test("graceful drain waits for background settlement and forces stuck streams at deadline", async () => {
  const steps: string[] = [];
  let release!: () => void;
  trackBackground(
    new Promise<void>((resolve) => {
      release = resolve;
    }),
  );
  const pending = drainServer(
    {
      stop: async (force) => {
        steps.push(force ? "force" : "stop");
      },
    },
    async () => {
      steps.push("close");
    },
    100,
  );
  await Bun.sleep(0);
  expect(steps).toEqual(["stop"]);
  release();
  await pending;
  expect(steps).toEqual(["stop", "close"]);
  steps.length = 0;
  await drainServer(
    {
      stop: (force) => {
        steps.push(force ? "force" : "stop");
        return force ? Promise.resolve() : new Promise(() => {});
      },
    },
    async () => {
      steps.push("close");
    },
    5,
  );
  expect(steps).toEqual(["stop", "force", "close"]);
});
