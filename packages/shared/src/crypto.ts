import { Type } from "@sinclair/typebox";
import { loadEnv } from "./env";
export interface Encrypted {
  ciphertext: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  authTag: Uint8Array<ArrayBuffer>;
  keyVersion: number;
}
export interface CryptoKeys {
  current: Uint8Array;
  keyVersion: number;
  previous?: Uint8Array;
}
const schema = Type.Object({
  OMNIROUTE_MASTER_KEY: Type.String({ minLength: 1 }),
  OMNIROUTE_MASTER_KEY_VERSION: Type.Integer({ minimum: 1, default: 1 }),
  OMNIROUTE_MASTER_KEY_PREVIOUS: Type.Optional(Type.String({ minLength: 1 })),
});
export function loadCryptoKeys(): CryptoKeys {
  const env = loadEnv(schema);
  const decode = (value: string, name: string) => {
    const bytes = Buffer.from(value, "base64");
    if (bytes.length !== 32 || bytes.toString("base64") !== value)
      throw new Error(`Invalid ${name}: expected base64 of 32 bytes`);
    return new Uint8Array(bytes);
  };
  return {
    current: decode(env.OMNIROUTE_MASTER_KEY, "OMNIROUTE_MASTER_KEY"),
    keyVersion: env.OMNIROUTE_MASTER_KEY_VERSION,
    ...(env.OMNIROUTE_MASTER_KEY_PREVIOUS
      ? {
          previous: decode(
            env.OMNIROUTE_MASTER_KEY_PREVIOUS,
            "OMNIROUTE_MASTER_KEY_PREVIOUS",
          ),
        }
      : {}),
  };
}
async function importKey(bytes: Uint8Array) {
  if (bytes.length !== 32) throw new Error("AES-256 requires a 32-byte key");
  return crypto.subtle.importKey(
    "raw",
    new Uint8Array(bytes),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
export async function encrypt(
  plaintext: Uint8Array,
  keys: CryptoKeys = loadCryptoKeys(),
): Promise<Encrypted> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await importKey(keys.current);
  const bytes = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, tagLength: 128 },
      key,
      new Uint8Array(plaintext),
    ),
  );
  return {
    ciphertext: bytes.slice(0, -16),
    authTag: bytes.slice(-16),
    iv,
    keyVersion: keys.keyVersion,
  };
}
export async function decrypt(
  record: Encrypted,
  keys: CryptoKeys = loadCryptoKeys(),
): Promise<Uint8Array> {
  const secret =
    record.keyVersion === keys.keyVersion
      ? keys.current
      : record.keyVersion === keys.keyVersion - 1
        ? keys.previous
        : undefined;
  if (!secret) throw new Error("Unknown encryption key version");
  if (record.iv.length !== 12 || record.authTag.length !== 16)
    throw new Error("Invalid encrypted record");
  const bytes = new Uint8Array(record.ciphertext.length + 16);
  bytes.set(record.ciphertext);
  bytes.set(record.authTag, record.ciphertext.length);
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(record.iv), tagLength: 128 },
      await importKey(secret),
      bytes,
    ),
  );
}
