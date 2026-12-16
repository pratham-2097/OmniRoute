import { Elysia } from "elysia";
import { AuthModel } from "./models";
import { AuthService } from "./service";
import { jwtPlugin, authPlugin, unauthorized } from "../../middleware";
import { env } from "../../config";
import { prisma } from "db";
import { t } from "elysia";

export const app = new Elysia({ prefix: "auth" })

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
        return status(400, {
          message: "Error while signing up",
        });
      }
    },
    {
      body: AuthModel.signupSchema,
      response: {
        200: AuthModel.signupResponseSchema,
        400: AuthModel.signupFailedResponseSchema,
      },
    },
  )
  .post(
    "/sign-in",
    async ({ jwt, body, status, cookie: { auth } }) => {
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
        role: "MEMBER",
        credits: user.credits,
      };
    },
    {
      response: {
        200: t.Object({
          id: t.String(),
          email: t.String(),
          role: t.String(),
          credits: t.Number(),
        }),
        401: unauthorized,
      },
    },
  );
