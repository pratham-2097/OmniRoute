-- AlterTable
ALTER TABLE "ModelProviderMapping" ADD COLUMN     "isFree" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Provider" ADD COLUMN     "freeTier" JSONB;
