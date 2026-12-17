import { errorCatalog } from "../packages/shared/src/errors";
const lines = [
  "# Gateway errors",
  "",
  "Provider errors pass through unchanged. Gateway errors carry an omniroute.docs reference.",
  "",
];
for (const [code, item] of Object.entries(errorCatalog))
  lines.push(
    "## " + code,
    "",
    String(item.status) + " — " + item.message,
    "",
    item.fix,
    "",
  );
await Bun.write(
  new URL("../docs/errors.md", import.meta.url),
  lines.join("\n"),
);
