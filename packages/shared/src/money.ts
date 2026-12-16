export function formatUsd(micros: bigint): string {
  const sign = micros < 0n ? "-" : "";
  const amount = micros < 0n ? -micros : micros;
  return `${sign}$${amount / 1000000n}.${(amount % 1000000n).toString().padStart(6, "0")}`;
}
