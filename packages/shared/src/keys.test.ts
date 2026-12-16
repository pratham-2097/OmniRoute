import { expect, test } from "bun:test";
import { generateApiKey, hashApiKey } from "./keys";
test("10000 CSPRNG keys are unique, correctly shaped and SHA256 hashed", () => {
  const keys = new Set<string>();
  for (let i = 0; i < 10000; i++) {
    const key = generateApiKey();
    expect(key).toMatch(/^sk-omni-[A-Za-z0-9_-]{43}$/);
    keys.add(key);
  }
  expect(keys.size).toBe(10000);
  expect(hashApiKey("fixture")).toMatch(/^[a-f0-9]{64}$/);
  expect(hashApiKey("fixture")).toBe(
    new Bun.CryptoHasher("sha256").update("fixture").digest("hex"),
  );
});
