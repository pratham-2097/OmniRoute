const hop = new Set([
  "connection",
  "keep-alive",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
  "cookie",
]);
export function upstreamHeaders(inbound: Headers): Headers {
  const headers = new Headers(inbound);
  const extra =
    inbound
      .get("connection")
      ?.split(",")
      .map((value) => value.trim().toLowerCase()) ?? [];
  for (const name of [...headers.keys()])
    if (
      hop.has(name) ||
      extra.includes(name) ||
      name.startsWith("proxy-") ||
      name.startsWith("x-omniroute-") ||
      name === "authorization" ||
      name === "x-api-key" ||
      name === "content-length"
    )
      headers.delete(name);
  headers.set("accept-encoding", "identity");
  headers.set("content-type", "application/json");
  return headers;
}
export function clientHeaders(upstream: Headers): Headers {
  const headers = new Headers(upstream);
  const extra =
    upstream
      .get("connection")
      ?.split(",")
      .map((value) => value.trim().toLowerCase()) ?? [];
  for (const name of [...headers.keys()])
    if (
      hop.has(name) ||
      extra.includes(name) ||
      name.startsWith("proxy-") ||
      ["content-encoding", "content-length", "set-cookie"].includes(name)
    )
      headers.delete(name);
  return headers;
}
