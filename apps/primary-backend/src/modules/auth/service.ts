import { env } from "../../config";
import { createRedis, hashApiKey } from "shared";
const redis = createRedis(env.REDIS_URL);
import { prisma } from "db";

export abstract class AuthService {
  static async signinLimit(ip: string, email: string): Promise<number> {
    const script =
      "local n=0; local ttl=0; for i,key in ipairs(KEYS) do local count=redis.call('INCR',key); if count==1 then redis.call('EXPIRE',key,ARGV[1]) end; if count>tonumber(ARGV[2]) then n=1; ttl=math.max(ttl,redis.call('TTL',key)) end end; return {n,ttl}";
    const result: unknown = await redis.send("EVAL", [
      script,
      "2",
      `rl:signin:ip:${hashApiKey(ip)}`,
      `rl:signin:email:${hashApiKey(email.toLowerCase())}`,
      String(env.SIGNIN_WINDOW_SECONDS),
      String(env.SIGNIN_MAX_ATTEMPTS),
    ]);
    if (!Array.isArray(result) || result.length !== 2)
      throw new Error("Invalid limiter response");
    return Number(result[0]) === 1 ? Math.max(1, Number(result[1])) : 0;
  }
  static async signup(email: string, password: string): Promise<string> {
    const passwordHash = await Bun.password.hash(password);
    const grant = BigInt(env.SIGNUP_GRANT_MICROS);
    const user = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email, password: passwordHash, credits: grant },
      });
      await tx.creditLedger.create({
        data: {
          userId: user.id,
          type: "GRANT",
          amountMicros: grant,
          balanceAfter: grant,
          note: "Signup grant",
        },
      });
      return user;
    });

    return user.id.toString();
  }

  static async signin(
    email: string,
    password: string,
  ): Promise<{ correctCredentials: boolean; userId?: string }> {
    const user = await prisma.user.findFirst({
      where: {
        email,
      },
    });

    if (!user) {
      return { correctCredentials: false };
    }

    if (!(await Bun.password.verify(password, user.password))) {
      return { correctCredentials: false };
    }
    return { correctCredentials: true, userId: user.id.toString() };
  }
}
