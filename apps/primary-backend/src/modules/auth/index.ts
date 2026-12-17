import { Prisma } from "../../../../../packages/db/generated/prisma/client";
import { Elysia } from "elysia";
import { AuthModel } from "./models";
import { AuthService } from "./service";
import { jwtPlugin, authPlugin, unauthorized } from "../../middleware";
import { env } from "../../config";
import { prisma } from "db";
import { t } from "elysia";

export const app = new Elysia({ prefix: "auth", detail: { tags: ["auth"] } })

  .use(jwtPlugin)

  .post(
    "/sign-up",
    async ({ body, status }) => {
      try {
        const userId = await AuthService.signup(body.email, body.password);
        return {
          id: userId,
        };
      } catch (e) {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === "P2002"
        )
          return status(409, { message: "Email already registered" });
        return status(500, { message: "Error while signing up" });
      }
    },
    {
      body: AuthModel.signupSchema,
      response: {
        200: AuthModel.signupResponseSchema,
        409: t.Object({ message: t.String() }),
        500: AuthModel.signupFailedResponseSchema,
      },
    },
  )
  .post(
    "/sign-in",
    async ({ jwt, body, status, cookie: { auth }, server, request, set }) => {
      try {
        const retryAfter = await AuthService.signinLimit(
          server?.requestIP(request)?.address ?? "unknown",
          body.email,
        );
        if (retryAfter) {
          set.headers["retry-after"] = String(retryAfter);
          return status(429, { message: "Too many attempts" });
        }
      } catch {
        return status(503, { message: "Sign-in temporarily unavailable" });
      }
      const { correctCredentials, userId } = await AuthService.signin(
        body.email,
        body.password,
      );

      if (correctCredentials && userId) {
        const user = await prisma.user.findUniqueOrThrow({
          where: { id: Number(userId) },
        });
        const token = await jwt.sign({
          sub: userId,
          tv: user.tokenVersion,
          exp: Math.floor(Date.now() / 1000) + env.JWT_TTL_SECONDS,
        });
        auth!.set({
          value: token,
          httpOnly: true,
          secure: env.COOKIE_SECURE,
          sameSite: "lax",
          path: "/",
          maxAge: env.JWT_TTL_SECONDS,
        });

        return {
          message: "Signed in Successfully",
        };
      } else {
        return status(403, {
          message: "Incorrect credentials",
        });
      }
    },
    {
      body: AuthModel.signinSchema,
      response: {
        200: AuthModel.signinResponseSchema,
        403: AuthModel.signinFailureSchema,
        429: t.Object({ message: t.String() }),
        503: t.Object({ message: t.String() }),
      },
    },
  )
  .post(
    "/sign-out",
    ({ cookie: { auth } }) => {
      auth!.set({
        value: "",
        httpOnly: true,
        secure: env.COOKIE_SECURE,
        sameSite: "lax",
        path: "/",
        maxAge: 0,
        expires: new Date(0),
      });
      return { message: "Signed out" };
    },
    { response: { 200: t.Object({ message: t.String() }) } },
  )
  .use(authPlugin)
  .get(
    "/me",
    async ({ userId }) => {
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: userId },
      });
      return {
        id: user.id.toString(),
        email: user.email,
        role: user.role,
        credits: user.credits.toString(),
      };
    },
    {
      response: {
        200: t.Object({
          id: t.String(),
          email: t.String(),
          role: t.String(),
          credits: t.String(),
        }),
        401: unauthorized,
      },
    },
  );
