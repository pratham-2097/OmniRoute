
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
