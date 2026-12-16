import { Elysia, t } from "elysia";
import { jwt } from "@elysiajs/jwt";
import { prisma } from "db";
import { env } from "./config";
export const jwtPlugin = new Elysia({ name: "jwt-plugin" }).use(
  jwt({ name: "jwt", secret: env.JWT_SECRET }),
);
export const authPlugin = new Elysia({ name: "auth-plugin" })
  .use(jwtPlugin)
  .resolve({ as: "scoped" }, async ({ cookie: { auth }, jwt, status }) => {
    const decoded = await jwt.verify(
      typeof auth?.value === "string" ? auth.value : undefined,
    );
    if (
      !decoded ||
      !decoded.sub ||
      typeof decoded.exp !== "number" ||
      decoded.exp <= Math.floor(Date.now() / 1000)
    )
      return status(401, { message: "Unauthorized" });
    const userId = Number(decoded.sub);
    if (!Number.isSafeInteger(userId))
      return status(401, { message: "Unauthorized" });
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || decoded.tv !== user.tokenVersion)
      return status(401, { message: "Unauthorized" });
    return { userId, role: user.role };
  });
export const unauthorized = t.Object({ message: t.String() });

export const requireAdmin = new Elysia({ name: "require-admin" })
  .use(authPlugin)
  .onBeforeHandle({ as: "scoped" }, ({ role, status }) => {
    if (role !== "ADMIN") return status(403, { message: "Forbidden" });
  })
  .as("scoped");
