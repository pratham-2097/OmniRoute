import { prisma } from "db";
import { UsageService } from "../usage/service";
export type Filter = {
  model?: string;
  provider?: string;
  status?: string;
  free?: boolean;
  cursor?: string;
};
export function filters(userId: number, query: Filter) {
  return {
    userId,
    ...(query.model ? { requestedModel: { contains: query.model } } : {}),
    ...(query.status ? { status: query.status as "OK" } : {}),
    ...(query.provider || query.free !== undefined
      ? {
          modelProviderMapping: {
            ...(query.provider ? { provider: { slug: query.provider } } : {}),
            ...(query.free !== undefined ? { isFree: query.free } : {}),
          },
        }
      : {}),
  };
}
export abstract class LogsService {
  static async list(userId: number, query: Filter) {
    const where = filters(userId, query);
    if (
      query.cursor &&
      !(await prisma.conversation.findFirst({
        where: { ...where, id: query.cursor },
      }))
    )
      return null;
    const rows = await prisma.conversation.findMany({
      where,
      include: { modelProviderMapping: { include: { provider: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 51,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    return {
      rows: rows
        .slice(0, 50)
        .map((row) => ({
          ...UsageService.dto(row),
          provider: row.modelProviderMapping?.provider.slug ?? null,
          attemptDetails: row.attemptDetails,
          gatewayHeaders: row.gatewayHeaders,
        })),
      nextCursor: rows.length > 50 ? rows[49]!.id : null,
    };
  }
}
