import { expect, test } from "bun:test";
import { formatUsd } from "./money";
test("USD formatting preserves micro-dollar precision and large integer balances", () => {
  expect(formatUsd(1n)).toBe("$0.000001");
  expect(formatUsd(1500000n)).toBe("$1.500000");
  expect(formatUsd(-1n)).toBe("-$0.000001");
  expect(formatUsd(9007199254740993n)).toBe("$9007199254.740993");
});
