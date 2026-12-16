import { expect, test } from "bun:test";
import { costMicros } from "./pricing";
const prices = {
  inputMicrosPerMTok: 50000n,
  outputMicrosPerMTok: 100000n,
  cacheReadMicrosPerMTok: 10000n,
  cacheWriteMicrosPerMTok: 75000n,
};
const zero = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};
test("integer pricing rounds once and uses cache prices with null fallback", () => {
  expect(costMicros(zero, prices)).toBe(0n);
  expect(costMicros({ ...zero, inputTokens: 1 }, prices)).toBe(1n);
  expect(
    costMicros(
      {
        inputTokens: 1000000,
        outputTokens: 1000000,
        cacheReadTokens: 1000000,
        cacheWriteTokens: 1000000,
      },
      prices,
    ),
  ).toBe(235000n);
  expect(
    costMicros(
      { ...zero, cacheReadTokens: 1000000, cacheWriteTokens: 1000000 },
      {
        ...prices,
        cacheReadMicrosPerMTok: null,
        cacheWriteMicrosPerMTok: null,
      },
    ),
  ).toBe(100000n);
  expect(() => costMicros({ ...zero, inputTokens: -1 }, prices)).toThrow();
});
