export function retryDelay(attempt: number, random = Math.random): number {
  return Math.floor(random() * Math.min(2000, 200 * 2 ** attempt));
}
export function retryable(error: unknown): boolean {
  return (
    error instanceof Error &&
    ["ECONNRESET", "ECONNREFUSED", "EPIPE", "ConnectionClosed"].includes(
      "code" in error ? String(error.code) : error.name,
    )
  );
}
