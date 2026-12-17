import { loadEnv, gatewayEnvSchema, openAiError, log } from "shared";
import { getAdapter } from "../providers/registry";
import { isRecord } from "../providers/http";
import type {
  GatewayRequest,
  NormalizedUsage,
  Timeouts,
  UpstreamTarget,
} from "../providers/types";
import { TranslationError } from "../translate/openai-to-anthropic";
import { catalog, resolveModel } from "./resolve-model";
import { credentialsFor, credentialSecret } from "./credentials";
export interface RoutingResult {
  response: Response;
  attempts: number;
  target?: UpstreamTarget;
  usage?: NormalizedUsage | Promise<NormalizedUsage>;
}
async function firstByte(
  response: Response,
  milliseconds: number,
): Promise<Response> {
  if (!response.body) return response;
  const reader = response.body.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    let first: Awaited<ReturnType<typeof reader.read>>;
    const deadline = Date.now() + milliseconds;
    do {
      first = await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("Upstream first byte timed out")),
            Math.max(1, deadline - Date.now()),
          );
        }),
      ]);
      clearTimeout(timer);
    } while (!first.done && first.value.byteLength === 0);
    if (first.done) throw new Error("Upstream returned an empty stream");
    let initial: Uint8Array | undefined = first.value;
    const body = new ReadableStream<Uint8Array>(
      {
        async pull(controller) {
          if (initial) {
            controller.enqueue(initial);
            initial = undefined;
            return;
          }
          try {
            const next = await reader.read();
            if (next.done) {
              controller.close();
              reader.releaseLock();
            } else controller.enqueue(next.value);
          } catch (error) {
            controller.error(error);
          }
        },
        cancel: (reason) => reader.cancel(reason),
      },
      { highWaterMark: 0 },
    );
    return new Response(body, {
      status: response.status,
      headers: response.headers,
    });
  } catch (error) {
    void reader.cancel(error).catch(() => {});
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
export async function route(
  req: GatewayRequest,
  timeouts?: Timeouts,
  beforeSend?: (target: UpstreamTarget) => Promise<void>,
): Promise<RoutingResult> {
  if (
    [...req.headers.keys()].some((name) => name.startsWith("x-claude-code-")) ||
    req.headers.get("user-agent")?.startsWith("claude-cli/")
  )
    return {
      response: openAiError(
        400,
        "unsupported_client",
        "Claude Code requires the native Messages endpoint",
      ),
      attempts: 0,
    };
  if (!isRecord(req.json) || typeof req.json.model !== "string")
    return {
      response: openAiError(400, "invalid_request", "Expected a model name"),
      attempts: 0,
    };
  const model = resolveModel(req.json.model, await catalog());
  if (!model)
    return {
      response: openAiError(404, "model_not_found", "Unknown model"),
      attempts: 0,
    };
  const candidates = model.modelProviderMappings
    .filter(
      (mapping) =>
        mapping.enabled &&
        mapping.provider.enabled &&
        getAdapter(mapping.provider.kind)?.supports(req.clientFormat),
    )
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      const left = a.inputPriceMicrosPerMTok + a.outputPriceMicrosPerMTok,
        right = b.inputPriceMicrosPerMTok + b.outputPriceMicrosPerMTok;
      return left < right ? -1 : left > right ? 1 : a.id - b.id;
    });
  if (!candidates.length)
    return {
      response: openAiError(
        404,
        "model_not_found",
        "No enabled mapping supports this format",
      ),
      attempts: 0,
    };
  const env = loadEnv(gatewayEnvSchema);
  const limits = timeouts ?? {
    firstByteMs: env.UPSTREAM_FIRST_BYTE_TIMEOUT_MS,
    idleMs: env.UPSTREAM_IDLE_TIMEOUT_MS,
    totalMs: env.UPSTREAM_TOTAL_TIMEOUT_MS,
  };
  let attempts = 0;
  let last: Response | undefined;
  let lastTarget: UpstreamTarget | undefined;
  const decorate = (response: Response, target: UpstreamTarget) => {
    const headers = new Headers(response.headers);
    headers.set("x-omniroute-request-id", req.requestId);
    headers.set("x-omniroute-model", model.slug);
    headers.set("x-omniroute-provider", target.providerSlug);
    return new Response(response.body, { status: response.status, headers });
  };
  for (const mapping of candidates) {
    const adapter = getAdapter(mapping.provider.kind)!;
    for (const credential of await credentialsFor(mapping.providerId)) {
      if (req.signal.aborted)
        return {
          response: openAiError(502, "client_aborted", "Request cancelled"),
          attempts,
        };
      let secret: string;
      try {
        secret = await credentialSecret(credential);
      } catch {
        log("warn", "Provider credential unavailable", {
          request_id: req.requestId,
        });
        continue;
      }
      const target: UpstreamTarget = {
        mappingId: mapping.id,
        providerId: mapping.providerId,
        providerSlug: mapping.provider.slug,
        kind: mapping.provider.kind,
        baseUrl: mapping.provider.baseUrl,
        upstreamModelId: mapping.upstreamModelId,
        credential: { id: credential.id, secret },
        prices: {
          inputMicrosPerMTok: mapping.inputPriceMicrosPerMTok,
          outputMicrosPerMTok: mapping.outputPriceMicrosPerMTok,
          cacheReadMicrosPerMTok: mapping.cacheReadPriceMicrosPerMTok,
          cacheWriteMicrosPerMTok: mapping.cacheWritePriceMicrosPerMTok,
        },
      };
      if (beforeSend) await beforeSend(target);
      attempts++;
      const started = Date.now();
      const firstController = new AbortController();
      const firstTimer = setTimeout(
        () => firstController.abort(new Error("Upstream first byte timed out")),
        limits.firstByteMs,
      );
      try {
        const result = await adapter.send(
          {
            ...req,
            signal: AbortSignal.any([req.signal, firstController.signal]),
          },
          target,
          limits,
        );
        if (firstController.signal.aborted)
          throw new Error("Upstream first byte timed out");
        let response =
          result.kind === "json"
            ? Response.json(result.body, {
                status: result.status,
                headers: result.headers,
              })
            : result.response;
        if (!response.ok) {
          if (adapter.classify(response.status, response.headers) === "fatal") {
            if (last?.body) void last.body.cancel().catch(() => {});
            return { response: decorate(response, target), attempts, target };
          }
          if (last?.body) void last.body.cancel().catch(() => {});
          last = response;
          lastTarget = target;
          continue;
        }
        response = await firstByte(
          response,
          Math.max(1, limits.firstByteMs - (Date.now() - started)),
        );
        if (firstController.signal.aborted) {
          void response.body?.cancel().catch(() => {});
          throw new Error("Upstream first byte timed out");
        }
        if (last?.body) void last.body.cancel().catch(() => {});
        return {
          response: decorate(response, target),
          attempts,
          target,
          ...(result.kind === "translated" || result.kind === "json"
            ? { usage: result.usage }
            : {}),
        };
      } catch (error) {
        firstController.abort(error);
        if (error instanceof TranslationError) {
          if (last?.body) void last.body.cancel().catch(() => {});
          return {
            response: openAiError(400, "invalid_request", error.message),
            attempts,
          };
        }
        if (req.signal.aborted) break;
      } finally {
        clearTimeout(firstTimer);
      }
    }
  }
  return {
    response:
      last && lastTarget
        ? decorate(last, lastTarget)
        : openAiError(
            502,
            "upstream_unavailable",
            "All upstream targets failed before the first byte",
          ),
    attempts,
  };
}
