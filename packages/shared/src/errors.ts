export function openAiError(
  status: number,
  code: string,
  message: string,
): Response {
  return Response.json(
    { error: { message, type: "gateway_error", code } },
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
