# Claude Code through OmniRoute

Set ANTHROPIC_BASE_URL to the gateway root, for example http://localhost:4000, and ANTHROPIC_AUTH_TOKEN to your OmniRoute API key through your private environment. Choose an enabled Anthropic upstream model ID. Provider credentials stay encrypted on the gateway.

Only Anthropic providers serve Claude Code. Requests retain their exact bytes, beta/version headers and cache_control fields. Native streams and provider errors pass through. Token counting is authenticated and unbilled.

Run bun run conformance -- --client claude-code against a dedicated disposable test database with normal gateway env. Cases cover JSON, thinking/tool streaming, cache controls, multiple betas, subagents, optional hints, error forwarding and count_tokens. Kill-switch coverage is pending M4-02.

Fixtures are hand-built protocol examples. They contain fake data. Use the opt-in development recorder to capture real sessions, inspect scrubbed files manually, then replace examples where appropriate.

Protocol reference https://code.claude.com/docs/en/llm-gateway-protocol.
