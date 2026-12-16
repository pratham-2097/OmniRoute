-- CreateEnum
CREATE TYPE "LedgerType" AS ENUM ('GRANT', 'TOPUP', 'RESERVE', 'SETTLE', 'REFUND', 'ADJUST');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('OK', 'UPSTREAM_ERROR', 'GATEWAY_ERROR', 'BLOCKED', 'KILLED', 'CLIENT_ABORT', 'INSUFFICIENT_CREDITS');

-- DropForeignKey
ALTER TABLE "Conversation" DROP CONSTRAINT "Conversation_modelProviderMappingId_fkey";

-- AlterTable
ALTER TABLE "ApiKey" ALTER COLUMN "creditsConsumed" SET DATA TYPE BIGINT;

-- AlterTable
ALTER TABLE "Conversation" DROP CONSTRAINT "Conversation_pkey",
DROP COLUMN "input",
DROP COLUMN "output",
ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "cacheReadTokens" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "cacheWriteTokens" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "clientFormat" "ApiFormat" NOT NULL,
ADD COLUMN     "costMicros" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "endpoint" TEXT NOT NULL,
ADD COLUMN     "errorCode" TEXT,
ADD COLUMN     "httpStatus" INTEGER NOT NULL,
ADD COLUMN     "latencyMs" INTEGER NOT NULL,
ADD COLUMN     "providerCredentialId" TEXT,
ADD COLUMN     "reasoningTokens" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "requestedModel" TEXT NOT NULL,
ADD COLUMN     "servedModel" TEXT,
ADD COLUMN     "status" "RequestStatus" NOT NULL,
ADD COLUMN     "stream" BOOLEAN NOT NULL,
ADD COLUMN     "ttftMs" INTEGER,
ADD COLUMN     "usageEstimated" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ALTER COLUMN "modelProviderMappingId" DROP NOT NULL,
ALTER COLUMN "inputTokenCount" SET DEFAULT 0,
ALTER COLUMN "outputTokenCount" SET DEFAULT 0,
ADD CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id");
DROP SEQUENCE "Conversation_id_seq";

-- AlterTable
ALTER TABLE "User" ALTER COLUMN "credits" SET DEFAULT 0,
ALTER COLUMN "credits" SET DATA TYPE BIGINT;

-- CreateTable
CREATE TABLE "CreditLedger" (
    "id" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "type" "LedgerType" NOT NULL,
    "amountMicros" BIGINT NOT NULL,
    "balanceAfter" BIGINT NOT NULL,
    "conversationId" TEXT,
    "idempotencyKey" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditLedger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequestRecording" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "ciphertext" BYTEA NOT NULL,
    "iv" BYTEA NOT NULL,
    "authTag" BYTEA NOT NULL,
    "keyVersion" INTEGER NOT NULL,
    "redacted" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RequestRecording_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProviderCredential" (
    "id" TEXT NOT NULL,
    "providerId" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "ciphertext" BYTEA NOT NULL,
    "iv" BYTEA NOT NULL,
    "authTag" BYTEA NOT NULL,
    "keyVersion" INTEGER NOT NULL,
    "last4" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProviderCredential_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CreditLedger_idempotencyKey_key" ON "CreditLedger"("idempotencyKey");

-- CreateIndex
CREATE INDEX "CreditLedger_userId_createdAt_idx" ON "CreditLedger"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "CreditLedger_type_createdAt_idx" ON "CreditLedger"("type", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RequestRecording_conversationId_key" ON "RequestRecording"("conversationId");

-- CreateIndex
CREATE INDEX "RequestRecording_expiresAt_idx" ON "RequestRecording"("expiresAt");

-- CreateIndex
CREATE INDEX "ProviderCredential_providerId_enabled_idx" ON "ProviderCredential"("providerId", "enabled");

-- CreateIndex
CREATE INDEX "Conversation_userId_createdAt_idx" ON "Conversation"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Conversation_apiKeyId_createdAt_idx" ON "Conversation"("apiKeyId", "createdAt");

-- AddForeignKey
ALTER TABLE "CreditLedger" ADD CONSTRAINT "CreditLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_modelProviderMappingId_fkey" FOREIGN KEY ("modelProviderMappingId") REFERENCES "ModelProviderMapping"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestRecording" ADD CONSTRAINT "RequestRecording_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderCredential" ADD CONSTRAINT "ProviderCredential_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "Provider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Legacy credit units were undefined; use the documented zero-grant migration policy.
UPDATE "User" SET "credits" = 0;
UPDATE "ApiKey" SET "creditsConsumed" = 0;
INSERT INTO "CreditLedger" ("id", "userId", "type", "amountMicros", "balanceAfter", "note")
SELECT gen_random_uuid()::text, "id", 'GRANT', 0, 0, 'Legacy balance reset to micro-dollars' FROM "User";
