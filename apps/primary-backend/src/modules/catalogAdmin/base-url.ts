import { lookup } from "node:dns/promises";
export async function validateBaseUrl(value: string, local: boolean) {
  const url = new URL(value);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error("Invalid provider URL");
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const addresses = await lookup(host, { all: true });
  const privateAddress = (ip: string) =>
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.|::|f[cd]|fe[89ab])/i.test(
      ip,
    ) || ip.includes("::ffff:");
  const metadata = (ip: string) =>
    ip.startsWith("169.254.") || ip === "fd00:ec2::254";
  if (
    !addresses.length ||
    addresses.some((a) => metadata(a.address)) ||
    (!local && addresses.some((a) => privateAddress(a.address)))
  )
    throw Error("Private provider URL requires the local preset");
}
