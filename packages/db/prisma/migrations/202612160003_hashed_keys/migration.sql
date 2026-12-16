ALTER TABLE "ApiKey" ADD COLUMN "keyPrefix" TEXT, ADD COLUMN "keyHash" TEXT, ADD COLUMN "deletedAt" TIMESTAMP(3);
UPDATE "ApiKey" SET "keyPrefix" = left("apiKey",12), "keyHash" = encode(sha256(convert_to("apiKey",'UTF8')),'hex');
ALTER TABLE "ApiKey" ALTER COLUMN "keyPrefix" SET NOT NULL, ALTER COLUMN "keyHash" SET NOT NULL;
DROP INDEX "ApiKey_apiKey_key";
ALTER TABLE "ApiKey" DROP COLUMN "apiKey";
CREATE UNIQUE INDEX "ApiKey_keyHash_key" ON "ApiKey"("keyHash");
