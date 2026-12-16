export function generateApiKey(): string {
  return `sk-omni-${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url")}`;
}
export function hashApiKey(key: string): string {
  return new Bun.CryptoHasher("sha256").update(key).digest("hex");
}
