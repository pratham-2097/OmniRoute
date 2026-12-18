import { detectClient } from "../protocol/detect-client";
import { publish } from "shared";
import { prisma } from "db";
import type {
  GatewayRequest,
  NormalizedUsage,
  UpstreamTarget,
} from "../providers/types";
export const zeroUsage: NormalizedUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  reasoningTokens: 0,
  estimated: false,
};
export interface Settlement {
  recording?: Awaited<
    ReturnType<typeof import("../recording/record").recording>
  >;
  request: GatewayRequest;
  userId: number;
  apiKeyId: number;
  reserved: bigint;
  cost: bigint;
  usage: NormalizedUsage;
  target?: UpstreamTarget;
  httpStatus: number;
  latencyMs: number;
  attempts: number;
}
export async function settle(value: Settlement) {
  const committed = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: value.userId },
      data: { credits: { increment: 0n } },
    });
    const idempotencyKey = `settle:${value.request.requestId}`;
    if (await tx.creditLedger.findUnique({ where: { idempotencyKey } })) return;
    const balance = await tx.user.update({
      where: { id: value.userId },
      data: { credits: { increment: value.reserved - value.cost } },
    });
    await tx.creditLedger.create({
      data: {
        userId: value.userId,
        type: "SETTLE",
        amountMicros: value.reserved - value.cost,
        balanceAfter: balance.credits,
        conversationId: value.request.requestId,
        idempotencyKey,
      },
    });
    await tx.conversation.create({
      data: {
        attemptDetails: value.request.attemptDetails,
        gatewayHeaders: {
          "x-omniroute-request-id": value.request.requestId,
          ...(value.target
            ? {
                "x-omniroute-provider": value.target.providerSlug,
                "x-omniroute-model": (value.request.json as { model: string })
                  .model,
              }
            : {}),
          ...(!value.request.stream
            ? { "x-omniroute-cost-micros": value.cost.toString() }
            : {}),
        },
        id: value.request.requestId,
        userId: value.userId,
        apiKeyId: value.apiKeyId,
        client: value.request.client ?? detectClient(value.request.headers),
        endpoint: value.request.endpoint,
        clientFormat: value.request.clientFormat,
        requestedModel: (value.request.json as { model: string }).model,
        servedModel: value.target?.upstreamModelId,
        modelProviderMappingId: value.target?.mappingId,
        providerCredentialId: value.target?.credential.id,
        stream: value.request.stream,
        status: value.httpStatus < 400 ? "OK" : "UPSTREAM_ERROR",
        httpStatus: value.httpStatus,
        inputTokenCount: value.usage.inputTokens,
        outputTokenCount: value.usage.outputTokens,
        cacheReadTokens: value.usage.cacheReadTokens,
        cacheWriteTokens: value.usage.cacheWriteTokens,
        reasoningTokens: value.usage.reasoningTokens,
        usageEstimated: value.usage.estimated,
        costMicros: value.cost,
        latencyMs: value.latencyMs,
        attempts: value.attempts,
      },
    });
    if (value.recording)
      await tx.requestRecording.create({
        data: { conversationId: value.request.requestId, ...value.recording },
      });
    await tx.apiKey.update({
      where: { id: value.apiKeyId },
      data: {
        creditsConsumed: { increment: value.cost },
        lastUsed: new Date(),
      },
    });
    return true;
  });
  if (committed)
    await publish({
      type: "request.completed",
      requestId: value.request.requestId,
      userId: value.userId,
      apiKeyId: value.apiKeyId,
      costMicros: value.cost.toString(),
      httpStatus: value.httpStatus,
    });
}
