export interface Prices {
  inputMicrosPerMTok: bigint;
  outputMicrosPerMTok: bigint;
  cacheReadMicrosPerMTok: bigint | null;
  cacheWriteMicrosPerMTok: bigint | null;
}
export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}
export function ceilDiv(value: bigint, divisor: bigint): bigint {
  if (value < 0n || divisor <= 0n) throw new Error("Invalid ceilDiv operands");
  return (value + divisor - 1n) / divisor;
}
export function costMicros(usage: Usage, prices: Prices): bigint {
  for (const count of [
    usage.inputTokens,
    usage.outputTokens,
    usage.cacheReadTokens,
    usage.cacheWriteTokens,
  ])
    if (!Number.isSafeInteger(count) || count < 0)
      throw new Error("Invalid token count");
  for (const price of Object.values(prices))
    if (price !== null && price < 0n) throw new Error("Negative token price");
  return ceilDiv(
    BigInt(usage.inputTokens) * prices.inputMicrosPerMTok +
      BigInt(usage.outputTokens) * prices.outputMicrosPerMTok +
      BigInt(usage.cacheReadTokens) *
        (prices.cacheReadMicrosPerMTok ?? prices.inputMicrosPerMTok) +
      BigInt(usage.cacheWriteTokens) *
        (prices.cacheWriteMicrosPerMTok ?? prices.inputMicrosPerMTok),
    1000000n,
  );
}
