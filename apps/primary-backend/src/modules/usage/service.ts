import { prisma } from "db";
import { decrypt } from "shared";
import type { Conversation } from "../../../../../packages/db/generated/prisma/client";
export abstract class UsageService {
  static dto(row: Conversation) {
    return {
      id: row.id,
      apiKeyId: row.apiKeyId.toString(),
      requestedModel: row.requestedModel,
      servedModel: row.servedModel,
      status: row.status,
      httpStatus: row.httpStatus,
      stream: row.stream,
      inputTokens: row.inputTokenCount,
      outputTokens: row.outputTokenCount,
      cacheReadTokens: row.cacheReadTokens,
      cacheWriteTokens: row.cacheWriteTokens,
      costMicros: row.costMicros.toString(),
      latencyMs: row.latencyMs,
      ttftMs: row.ttftMs,
      usageEstimated: row.usageEstimated,
      createdAt: row.createdAt.toISOString(),
    };
  }
  static async list(
    userId: number,
    query: { cursor?: string; apiKeyId?: string },
  ) {
    if (
      query.cursor &&
      !(await prisma.conversation.findFirst({
        where: { id: query.cursor, userId },
      }))
    )
      return null;
    const rows = await prisma.conversation.findMany({
      where: {
        userId,
        ...(query.apiKeyId ? { apiKeyId: Number(query.apiKeyId) } : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 51,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    return {
      conversations: rows.slice(0, 50).map(this.dto),
      nextCursor: rows.length > 50 ? rows[49]!.id : null,
    };
  }
  static async detail(userId: number, id: string) {
    const row = await prisma.conversation.findFirst({
      where: { id, userId },
      include: { recording: true },
    });
    if (!row) return null;
    const record = row.recording;
    return {
      ...this.dto(row),
      recording:
        record && record.expiresAt > new Date()
          ? {
              content: JSON.parse(
                new TextDecoder().decode(await decrypt(record)),
              ) as unknown,
              redacted: record.redacted,
              expiresAt: record.expiresAt.toISOString(),
            }
          : null,
    };
  }
  static async breakdown(
    userId: number,
    from: Date,
    to: Date,
    bucket: "hour" | "day",
  ) {
    const rows = await prisma.conversation.findMany({
      where: { userId, createdAt: { gte: from, lt: to } },
      select: {
        createdAt: true,
        requestedModel: true,
        servedModel: true,
        apiKeyId: true,
        status: true,
        costMicros: true,
        inputTokenCount: true,
        outputTokenCount: true,
        cacheReadTokens: true,
        cacheWriteTokens: true,
        latencyMs: true,
        modelProviderMapping: {
          select: { provider: { select: { slug: true } } },
        },
      },
    });
    const groups = new Map<
      string,
      {
        date: string;
        model: string;
        provider: string;
        key: string;
        status: string;
        requests: number;
        input: number;
        output: number;
        cached: number;
        latency: number;
        micros: bigint;
      }
    >();
    for (const row of rows) {
      const dimensions = {
        date: row.createdAt.toISOString().slice(0, bucket === "hour" ? 13 : 10),
        model: row.servedModel ?? row.requestedModel,
        provider: row.modelProviderMapping?.provider.slug ?? "Unassigned",
        key: String(row.apiKeyId),
        status: row.status,
      };
      const id = JSON.stringify(dimensions);
      const entry = groups.get(id) ?? {
        ...dimensions,
        requests: 0,
        input: 0,
        output: 0,
        cached: 0,
        latency: 0,
        micros: 0n,
      };
      entry.requests++;
      entry.input += row.inputTokenCount;
      entry.output += row.outputTokenCount;
      entry.cached += row.cacheReadTokens + row.cacheWriteTokens;
      entry.latency += row.latencyMs;
      entry.micros += row.costMicros;
      groups.set(id, entry);
    }
    return Array.from(groups.values(), (row) => ({
      ...row,
      micros: row.micros.toString(),
    }));
  }
  static async summary(userId: number, range: { from?: string; to?: string }) {
    const row = await prisma.conversation.aggregate({
      where: {
        userId,
        createdAt: {
          ...(range.from ? { gte: new Date(range.from) } : {}),
          ...(range.to ? { lte: new Date(range.to) } : {}),
        },
      },
      _count: { _all: true },
      _sum: { costMicros: true, inputTokenCount: true, outputTokenCount: true },
    });
    return {
      requests: row._count._all,
      costMicros: (row._sum.costMicros ?? 0n).toString(),
      inputTokens: row._sum.inputTokenCount ?? 0,
      outputTokens: row._sum.outputTokenCount ?? 0,
    };
  }
}
