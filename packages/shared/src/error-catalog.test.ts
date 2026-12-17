import { expect, test } from "bun:test";
import { errorCatalog } from "./errors";
test("all literal gateway error codes are catalogued", async () => {
  const root = new URL("../../../", import.meta.url).pathname;
  for await (const path of new Bun.Glob("apps/api-backend/src/**/*.ts").scan(
    root,
  )) {
    if (path.endsWith(".test.ts")) continue;
    const source = await Bun.file(root + path).text();
    const codes = [
      ...source.matchAll(/openAiError\(\s*\d+,\s*"([^"]+)"/g),
      ...source.matchAll(/code:\s*"([^"]+)"/g),
    ];
    for (const match of codes)
      expect(Object.hasOwn(errorCatalog, match[1]!)).toBe(true);
  }
});
