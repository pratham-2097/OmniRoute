
## M3-05 HTTP Responses support

Use wire_api = "responses" and the gateway's /v1 base URL.
The gateway supports full-input HTTP Responses requests with store: false.
Only the verified OpenAI adapter is eligible for this protocol.
Function-call argument events and response SSE bytes pass through unchanged.

Verified against https://github.com/openai/codex/blob/main/codex-rs/core/src/client.rs.
The current Codex source constructs requests with store: false and also implements incremental continuations using previous_response_id.
Requests with previous_response_id are rejected with HTTP 400 by this gateway.
Stateful continuation needs the same upstream credential for the run; credential affinity and WebSocket transport are not implemented in M3-05.
A full-input HTTP request is the supported path.

## Configuration

Set OMNIROUTE_API_KEY privately to your gateway key. Add an OpenAI provider credential in Providers and enable the chosen mapping. With the existing seeded gpt-5-nano mapping, put this in your Codex config.toml:

```toml
model_provider = "omniroute"
model = "openai/gpt-5-nano"

[model_providers.omniroute]
name = "OmniRoute"
base_url = "http://localhost:4000/v1"
wire_api = "responses"
env_key = "OMNIROUTE_API_KEY"
```

Optional launcher attribution uses env_http_headers with header names mapped to environment variable names. Verify those variables are set before enabling the mapping.

Verified in the official Codex model-provider-info source:
https://github.com/openai/codex/blob/main/codex-rs/model-provider-info/src/lib.rs
The source defines env_key, env_http_headers and wire_api. It explicitly rejects wire_api = "chat".
The default originator codex_cli_rs is verified in the official login/src/auth/default_client.rs source.

## Live evidence still required

Five mock fixtures cover text, function argument deltas, reasoning items, upstream errors and billing. These are hand-built examples.

M3-09 remains pending until Pratham records at least two real Codex sessions through the dev recorder and reviews the scrubbed fixtures before committing them. There is currently no enabled OpenAI provider credential in the development database. Add one through Providers when ready. Never send that provider key in chat or put it in the Codex config.

The recorder is disabled by default. Set CONFORMANCE_RECORD_DIR only for a development gateway, run the sessions, and inspect every resulting JSON file for personal data and secrets. Incremental previous_response_id requests require credential affinity and remain explicitly unsupported.
