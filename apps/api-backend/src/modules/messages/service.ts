import { isRecord } from "../../providers/http";
import { anthropicError } from "shared";
export abstract class MessagesService {
  static async formatError(response: Response) {
    if (response.ok) return response;
    let body: unknown;
    try {
      body = await response.clone().json();
    } catch {
      return response;
    }
    if (
      !isRecord(body) ||
      !isRecord(body.error) ||
      body.error.type !== "gateway_error" ||
      !body.omniroute
    )
      return response;
    const result = anthropicError(
      response.status,
      response.status === 401
        ? "authentication_error"
        : response.status === 402
          ? "billing_error"
          : response.status === 429
            ? "rate_limit_error"
            : response.status >= 500
              ? "api_error"
              : "invalid_request_error",
      String(body.error.message),
    );
    return result;
  }
}
