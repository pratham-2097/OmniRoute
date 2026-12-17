import { prisma } from "db";
import { ceilDiv, loadEnv, gatewayEnvSchema } from "shared";
import type { GatewayRequest, UpstreamTarget } from "../providers/types";
import { isRecord } from "../providers/http";
export class InsufficientCredits extends Error {}
export async function reserve(
  userId: number,
  request: GatewayRequest,
  target: UpstreamTarget,
) {
  const env = loadEnv(gatewayEnvSchema);
  const json = isRecord(request.json) ? request.json : {};
  const output =
    json.max_tokens ??
    json.max_output_tokens ??
    json.max_completion_tokens ??
    env.DEFAULT_MAX_OUTPUT_TOKENS_FOR_RESERVE;
  if (typeof output !== "number" || !Number.isSafeInteger(output) || output < 0)
    throw new Error("Invalid maximum output tokens");
  const estimate = ceilDiv(
    BigInt(Math.ceil(request.rawBody.byteLength / 3)) *
      target.prices.inputMicrosPerMTok +
      BigInt(output) * target.prices.outputMicrosPerMTok,
    1000000n,
  );
  const cap = BigInt(env.RESERVE_MAX_MICROS);
  const amount = estimate < cap ? estimate : cap;
  await prisma.$transaction(async (tx) => {
    const result = await tx.user.updateMany({
      where: { id: userId, credits: { gte: amount } },
      data: { credits: { decrement: amount } },
    });
    if (!result.count) throw new InsufficientCredits();
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    await tx.creditLedger.create({
      data: {
        userId,
        type: "RESERVE",
        amountMicros: -amount,
        balanceAfter: user.credits,
        conversationId: request.requestId,
      },
    });
  });
  return amount;
}
