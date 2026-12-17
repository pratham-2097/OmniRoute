export const errorCatalog = {
  upstream_stream_error: {
    status: 502,
    message: "Upstream stream failed",
    fix: "Retry the request and check provider health.",
  },
  invalid_api_key: {
    status: 401,
    message: "Invalid API key",
    fix: "Create or enable a gateway key.",
  },
  rate_limited: {
    status: 429,
    message: "Rate limit exceeded",
    fix: "Wait for Retry-After or raise the key RPM limit.",
  },
  gateway_unavailable: {
    status: 503,
    message: "Gateway unavailable",
    fix: "Check database and gateway health.",
  },
  body_too_large: {
    status: 413,
    message: "Request body too large",
    fix: "Reduce the body or raise MAX_BODY_BYTES.",
  },
  unsupported_client: {
    status: 400,
    message: "Unsupported client",
    fix: "Use a supported endpoint for this client.",
  },
  invalid_request: {
    status: 400,
    message: "Invalid request",
    fix: "Check the endpoint request schema.",
  },
  model_not_found: {
    status: 404,
    message: "Model not found",
    fix: "Enable a compatible model mapping and credential.",
  },
  client_aborted: {
    status: 502,
    message: "Client aborted",
    fix: "Retry after restoring the client connection.",
  },
  upstream_unavailable: {
    status: 502,
    message: "Upstream unavailable",
    fix: "Check provider credentials, status and mappings.",
  },
  insufficient_credits: {
    status: 402,
    message: "Insufficient credits",
    fix: "Ask an administrator to grant credits.",
  },
  budget_exceeded: {
    status: 429,
    message: "Budget exceeded",
    fix: "Raise the budget or wait for its reset.",
  },
  run_killed: {
    status: 429,
    message: "Run killed",
    fix: "Start a new authorized run.",
  },
  provider_unavailable: {
    status: 502,
    message: "Provider unavailable",
    fix: "Check provider health and credentials.",
  },
  budget_unavailable: {
    status: 503,
    message: "Budget service unavailable",
    fix: "Restore Redis before retrying.",
  },
  guard_blocked: {
    status: 403,
    message: "Guard blocked",
    fix: "Review the configured guard policy.",
  },
} as const;
export function errorDocs(code: string) {
  return { docs: "docs/errors.md#" + code };
}
export function openAiError(
  status: number,
  code: string,
  message: string,
): Response {
  return Response.json(
    {
      error: { message, type: "gateway_error", code },
      omniroute: errorDocs(code),
    },
    { status },
  );
}
export function anthropicError(
  status: number,
  type: string,
  message: string,
): Response {
  return Response.json({ type: "error", error: { type, message } }, { status });
}
