import type { ClientKind } from "db";
export function detectClient(headers: Headers): ClientKind {
  if (
    [...headers.keys()].some((name) => name.startsWith("x-claude-code-")) ||
    headers.get("user-agent")?.startsWith("claude-cli/")
  )
    return "CLAUDE_CODE";
  const declared = headers.get("x-omniroute-client")?.toLowerCase();
  if (
    declared === "codex" ||
    headers.get("originator") === "codex_cli_rs" ||
    headers.get("user-agent")?.startsWith("codex_cli_rs/")
  )
    return "CODEX";
  if (declared === "pi") return "PI";
  if (declared === "sdk") return "SDK";
  return "UNKNOWN";
}
