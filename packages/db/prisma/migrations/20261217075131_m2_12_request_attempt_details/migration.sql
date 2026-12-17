-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "attemptDetails" JSONB,
ADD COLUMN     "gatewayHeaders" JSONB;
