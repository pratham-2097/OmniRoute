import { expect, test } from "bun:test";
import { encrypt, decrypt } from "./crypto";
const keys = {
  current: new Uint8Array(32).fill(7),
  keyVersion: 2,
  previous: new Uint8Array(32).fill(3),
};
test("AES-GCM roundtrip, tamper rejection, key versions and rotation", async () => {
  const plain = new TextEncoder().encode("fixture secret");
  const record = await encrypt(plain, keys);
  expect(await decrypt(record, keys)).toEqual(plain);
  expect(record.iv.length).toBe(12);
  expect(record.authTag.length).toBe(16);
  const changed = record.authTag.slice();
  changed[0] = changed[0]! ^ 1;
  await expect(
    decrypt({ ...record, authTag: changed }, keys),
  ).rejects.toThrow();
  await expect(decrypt({ ...record, keyVersion: 999 }, keys)).rejects.toThrow();
  const old = await encrypt(plain, { current: keys.previous, keyVersion: 1 });
  expect(await decrypt(old, keys)).toEqual(plain);
  expect(
    decrypt(record, { current: new Uint8Array(32).fill(9), keyVersion: 2 }),
  ).rejects.toThrow();
});
test("1000 encryptions have unique random IVs", async () => {
  const ivs = new Set<string>();
  for (let i = 0; i < 1000; i++) {
    const encrypted = await encrypt(new Uint8Array([i % 256]), keys);
    ivs.add(Buffer.from(encrypted.iv).toString("hex"));
  }
  expect(ivs.size).toBe(1000);
});
