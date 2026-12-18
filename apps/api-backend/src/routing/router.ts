import { detectClient } from "../protocol/detect-client";
import { freeQuotaBlocked, markFreeQuota } from "./free-quota";
import {
  allowCredential,
  breakerState,
  credentialFailed,
  credentialSucceeded,
} from "./breaker";
import { retryDelay, retryable } from "./retry";
import { upstreamTimeouts } from "./timeouts";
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
    req.clientFormat !== "ANTHROPIC_MESSAGES" &&
    (req.client ?? detectClient(req.headers)) === "CLAUDE_CODE"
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
  const modelName = req.json.model;
  const model = resolveModel(modelName, await catalog());
  if (!model)
    return {
      response: openAiError(404, "model_not_found", "Unknown model"),
      attempts: 0,
    };
  const preferFree = req.preferFree === true;
  const candidates = model.modelProviderMappings
    .filter(
      (mapping) =>
        (req.clientFormat !== "ANTHROPIC_MESSAGES" ||
          (mapping.provider.kind === "ANTHROPIC"
            ? mapping.upstreamModelId === modelName
            : (req.client ?? detectClient(req.headers)) !== "CLAUDE_CODE" &&
              req.endpoint !== "/v1/messages/count_tokens")) &&
        mapping.enabled &&
        mapping.provider.enabled &&
        getAdapter(mapping.provider.kind, req.clientFormat)?.supports(
          req.clientFormat,
        ),
    )
    .sort((a, b) => {
      if (preferFree && a.isFree !== b.isFree)
        return Number(b.isFree) - Number(a.isFree);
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
        (req.client ?? detectClient(req.headers)) === "CLAUDE_CODE"
          ? "Claude Code is Claude-only; enable an Anthropic mapping for this model"
          : "No enabled mapping supports this format",
      ),
      attempts: 0,
    };
  const env = loadEnv(gatewayEnvSchema);
  const limits = timeouts ?? upstreamTimeouts();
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
  const prepared = await Promise.all(
    candidates.map(async (mapping) => {
      const local =
        mapping.provider.slug === "ollama" &&
        (mapping.provider.freeTier as { kind?: string } | null)?.kind ===
          "local";
      const credentials = await Promise.all(
        (local
          ? [{ id: "local-" + mapping.providerId, priority: 100 }]
          : await credentialsFor(mapping.providerId)
        ).map(async (credential) => ({
          credential,
          state: await breakerState(credential.id),
        })),
      );
      credentials.sort(
        (a, b) =>
          Number(a.state !== "closed") - Number(b.state !== "closed") ||
          a.credential.priority - b.credential.priority,
      );
      return {
        mapping,
        credentials,
        health: credentials.some((value) => value.state === "closed") ? 0 : 1,
      };
    }),
  );
  prepared.sort(
    (a, b) =>
      (preferFree ? Number(b.mapping.isFree) - Number(a.mapping.isFree) : 0) ||
      a.mapping.priority - b.mapping.priority ||
      a.health - b.health ||
      candidates.indexOf(a.mapping) - candidates.indexOf(b.mapping),
  );
  for (const { mapping, credentials } of prepared) {
    const adapter = getAdapter(mapping.provider.kind, req.clientFormat)!;
    for (const { credential } of credentials) {
      if (mapping.isFree && (await freeQuotaBlocked(credential.id))) continue;
      if (!(await allowCredential(credential.id, env.CB_OPEN_SECONDS)))
        continue;
      for (let retry = 0; retry < env.RETRY_MAX_ATTEMPTS; retry++) {
        if (req.signal.aborted)
          return {
            response: openAiError(502, "client_aborted", "Request cancelled"),
            attempts,
          };
        let secret: string;
        try {
          secret = credential.id.startsWith("local-")
            ? ""
            : await credentialSecret(
                credential as Awaited<
                  ReturnType<typeof credentialsFor>
                >[number],
              );
        } catch {
          log("warn", "Provider credential unavailable", {
            request_id: req.requestId,
          });
          continue;
        }
        const target: UpstreamTarget = {
          local: credential.id.startsWith("local-"),
          mappingId: mapping.id,
          providerId: mapping.providerId,
          providerSlug: mapping.provider.slug,
          kind: mapping.provider.kind,
          baseUrl: mapping.provider.baseUrl,
          upstreamModelId: mapping.upstreamModelId,
          credential: { id: credential.id, secret },
          prices: {
            inputMicrosPerMTok: mapping.isFree
              ? 0n
              : mapping.inputPriceMicrosPerMTok,
            outputMicrosPerMTok: mapping.isFree
              ? 0n
              : mapping.outputPriceMicrosPerMTok,
            cacheReadMicrosPerMTok: mapping.isFree
              ? 0n
              : mapping.cacheReadPriceMicrosPerMTok,
            cacheWriteMicrosPerMTok: mapping.isFree
              ? 0n
              : mapping.cacheWritePriceMicrosPerMTok,
          },
        };
        if (beforeSend) await beforeSend(target);
        attempts++;
        const started = Date.now();
        const firstController = new AbortController();
        const firstTimer = setTimeout(
          () =>
            firstController.abort(new Error("Upstream first byte timed out")),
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
          req.attemptDetails?.push({
            provider: target.providerSlug,
            model: target.upstreamModelId,
            status: response.status,
            latencyMs: Date.now() - started,
            reason: response.ok ? "served" : "upstream_" + response.status,
          });
          if (!response.ok) {
            if (mapping.isFree && response.status === 429) {
              await markFreeQuota(
                credential.id,
                response.headers.get("retry-after"),
              );
              if (last?.body) void last.body.cancel().catch(() => {});
              last = response;
              lastTarget = target;
              break;
            }
            if (
              adapter.classify(response.status, response.headers) === "fatal"
            ) {
              if (last?.body) void last.body.cancel().catch(() => {});
              return { response: decorate(response, target), attempts, target };
            }
            const classification = adapter.classify(
              response.status,
              response.headers,
            );
            await credentialFailed(
              credential.id,
              env.CB_FAILURE_THRESHOLD,
              env.CB_OPEN_SECONDS,
              response.status === 429
                ? response.headers.get("retry-after")
                : null,
            );
            if (
              classification === "retry_same" &&
              retry + 1 < env.RETRY_MAX_ATTEMPTS
            ) {
              await response.body?.cancel();
              await Bun.sleep(retryDelay(retry));
              continue;
            }
            if (last?.body) void last.body.cancel().catch(() => {});
            last = response;
            lastTarget = target;
            break;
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
          await credentialSucceeded(credential.id);
          return {
            response: decorate(response, target),
            attempts,
            target,
            ...(result.kind === "translated" || result.kind === "json"
              ? { usage: result.usage }
              : {}),
          };
        } catch (error) {
          req.attemptDetails?.push({
            provider: target.providerSlug,
            model: target.upstreamModelId,
            status: 0,
            latencyMs: Date.now() - started,
            reason: "transport_or_timeout",
          });
          firstController.abort(error);
          if (error instanceof TranslationError) {
            if (last?.body) void last.body.cancel().catch(() => {});
            return {
              response: openAiError(400, "invalid_request", error.message),
              attempts,
            };
          }
          if (req.signal.aborted) break;
          await credentialFailed(
            credential.id,
            env.CB_FAILURE_THRESHOLD,
            env.CB_OPEN_SECONDS,
          );
          if (retryable(error) && retry + 1 < env.RETRY_MAX_ATTEMPTS) {
            await Bun.sleep(retryDelay(retry));
            continue;
          }
          break;
        } finally {
          clearTimeout(firstTimer);
        }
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
