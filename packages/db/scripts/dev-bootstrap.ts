import { assertDevDatabase } from "./dev-only";
assertDevDatabase();
const email = process.argv.slice(2).find((value) => value !== "--");
if (!email || !email.includes("@"))
  throw new Error("Usage: dev:bootstrap -- <email>");
const { prisma } = await import("../index");
const { encrypt } = await import("shared");
const { makeAdmin } = await import("./make-admin");
try {
  let user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    const password = Buffer.from(
      crypto.getRandomValues(new Uint8Array(32)),
    ).toString("base64url");
    const file = new URL(
      "../../../.dev-admin-credentials.txt",
      import.meta.url,
    );
    // Refuse to overwrite an existing credential file for a different account.
    const { writeFileSync } = await import("fs");
    writeFileSync(
      file,
      `Local development only\nEmail: ${email}\nPassword: ${password}\n`,
      { mode: 0o600, flag: "wx" },
    );
    user = await prisma.user.create({
      data: { email, password: await Bun.password.hash(password) },
    });
  }
  await makeAdmin(email);
  await prisma.$transaction(async (tx) => {
    const idempotencyKey = `dev-bootstrap:${user.id}`;
    if (await tx.creditLedger.findUnique({ where: { idempotencyKey } })) return;
    const funded = await tx.user.update({
      where: { id: user.id },
      data: { credits: { increment: 5000000n } },
    });
    await tx.creditLedger.create({
      data: {
        userId: user.id,
        type: "GRANT",
        amountMicros: 5000000n,
        balanceAfter: funded.credits,
        idempotencyKey,
        note: "Development mock test credits",
      },
    });
  });
  const company =
    (await prisma.company.findFirst({ where: { name: "Development mock" } })) ??
    (await prisma.company.create({
      data: { name: "Development mock", website: "http://localhost:4010" },
    }));
  const model = await prisma.model.upsert({
    where: { slug: "mock/echo" },
    create: {
      slug: "mock/echo",
      name: "Development echo (fixture prices)",
      companyId: company.id,
    },
    update: {},
  });
  const provider = await prisma.provider.upsert({
    where: { slug: "mock" },
    create: {
      slug: "mock",
      name: "Development mock",
      kind: "OPENAI_COMPATIBLE",
      apiFormat: "OPENAI_CHAT",
      baseUrl: "http://localhost:4010/v1",
      website: "http://localhost:4010",
    },
    update: { enabled: true },
  });
  await prisma.modelProviderMapping.upsert({
    where: {
      modelId_providerId: { modelId: model.id, providerId: provider.id },
    },
    create: {
      modelId: model.id,
      providerId: provider.id,
      upstreamModelId: "mock/echo",
      inputPriceMicrosPerMTok: 50000n,
      outputPriceMicrosPerMTok: 100000n,
    },
    update: { enabled: true },
  });
  if (
    !(await prisma.providerCredential.findFirst({
      where: { providerId: provider.id },
    }))
  ) {
    const secret = "fixture-development-mock";
    await prisma.providerCredential.create({
      data: {
        providerId: provider.id,
        label: "Development fixture only",
        last4: secret.slice(-4),
        ...(await encrypt(new TextEncoder().encode(secret))),
      },
    });
  }
  process.stdout.write(
    "Admin ready; existing passwords unchanged. New credentials are in .dev-admin-credentials.txt. Start mock: bun run --cwd packages/testkit mock:dev\n",
  );
} finally {
  await prisma.$disconnect();
}
