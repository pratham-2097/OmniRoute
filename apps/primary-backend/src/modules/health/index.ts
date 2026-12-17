import { Elysia, t } from "elysia";
import { prisma } from "db";
import { breakerState } from "shared";
import { requireAdmin } from "../../middleware";
export const app = new Elysia({
  prefix: "/health",
  detail: { tags: ["health"] },
})
  .use(requireAdmin)
  .get(
    "/providers",
    async () => ({
      providers: await Promise.all(
        (
          await prisma.providerCredential.findMany({
            where: { enabled: true },
            select: {
              id: true,
              label: true,
              provider: { select: { slug: true } },
            },
          })
        ).map(async (row) => ({
          credentialId: row.id,
          label: row.label,
          provider: row.provider.slug,
          state: await breakerState(row.id),
        })),
      ),
    }),
    {
      response: {
        200: t.Object({
          providers: t.Array(
            t.Object({
              credentialId: t.String(),
              label: t.String(),
              provider: t.String(),
              state: t.Union([
                t.Literal("closed"),
                t.Literal("open"),
                t.Literal("half_open"),
              ]),
            }),
          ),
        }),
        401: t.Object({ message: t.String() }),
        403: t.Object({ message: t.String() }),
      },
    },
  );
