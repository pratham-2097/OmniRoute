# Gateway errors

Provider errors pass through unchanged. Gateway errors carry an omniroute.docs reference.

## upstream_stream_error

502 — Upstream stream failed

Retry the request and check provider health.

## invalid_api_key

401 — Invalid API key

Create or enable a gateway key.

## rate_limited

429 — Rate limit exceeded

Wait for Retry-After or raise the key RPM limit.

## gateway_unavailable

503 — Gateway unavailable

Check database and gateway health.

## body_too_large

413 — Request body too large

Reduce the body or raise MAX_BODY_BYTES.

## unsupported_client

400 — Unsupported client

Use a supported endpoint for this client.

## invalid_request

400 — Invalid request

Check the endpoint request schema.

## model_not_found

404 — Model not found

Enable a compatible model mapping and credential.

## client_aborted

502 — Client aborted

Retry after restoring the client connection.

## upstream_unavailable

502 — Upstream unavailable

Check provider credentials, status and mappings.

## insufficient_credits

402 — Insufficient credits

Ask an administrator to grant credits.

## budget_exceeded

429 — Budget exceeded

Raise the budget or wait for its reset.

## run_killed

429 — Run killed

Start a new authorized run.

## provider_unavailable

502 — Provider unavailable

Check provider health and credentials.

## budget_unavailable

503 — Budget service unavailable

Restore Redis before retrying.

## guard_blocked

403 — Guard blocked

Review the configured guard policy.
