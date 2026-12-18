-- CreateEnum
CREATE TYPE "ClientKind" AS ENUM ('CLAUDE_CODE', 'CODEX', 'PI', 'SDK', 'UNKNOWN');

-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "client" "ClientKind" NOT NULL DEFAULT 'UNKNOWN';
