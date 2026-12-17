export function assertDevDatabase(env = process.env) {
  if (env.NODE_ENV === "production")
    throw new Error("Development scripts refuse production");
  const url = new URL(env.DATABASE_URL ?? "");
  const name = decodeURIComponent(url.pathname.slice(1));
  const localDefault =
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    name === "omniroute";
  if (!localDefault && !/_(dev|demo)$/.test(name))
    throw new Error("Database must be local omniroute or end in _dev/_demo");
}
