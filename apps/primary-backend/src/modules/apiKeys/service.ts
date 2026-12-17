import { prisma } from "db";

import { generateApiKey, hashApiKey, invalidateApiKey } from "shared";

export abstract class ApiKeyService {
  static async createApiKey(
    name: string,
    userId: number,
  ): Promise<{
    id: string;
    apiKey: string;
  }> {
    const apiKey = generateApiKey();
    const apiKeyDb = await prisma.apiKey.create({
      data: {
        name,
        keyPrefix: apiKey.slice(0, 12),
        keyHash: hashApiKey(apiKey),
        userId,
      },
    });

    return {
      id: apiKeyDb.id.toString(),
      apiKey,
    };
  }

  static async getApiKeys(userId: number) {
    const apiKeys = await prisma.apiKey.findMany({
      where: {
        userId: userId,
        deleted: false,
      },
    });

    return apiKeys.map((apiKey) => ({
      id: apiKey.id.toString(),
      keyPrefix: apiKey.keyPrefix,
      name: apiKey.name,
      creditsConsumed: apiKey.creditsConsumed.toString(),
      lastUsed: apiKey.lastUsed,
      disabled: apiKey.disabled,
      rpmLimit: apiKey.rpmLimit,
      recordingEnabled: apiKey.recordingEnabled,
      recordingTtlHours: apiKey.recordingTtlHours,
    }));
  }

  static async updateApiKeyDisabled(
    apiKeyId: number,
    userId: number,
    disabled: boolean,
  ) {
    const key = await prisma.apiKey.update({
      where: {
        id: apiKeyId,
        userId,
      },
      data: {
        disabled,
      },
    });
    await invalidateApiKey(key.keyHash);
  }

  static async delete(id: number, userId: number) {
    const key = await prisma.apiKey.update({
      where: {
        id,
        userId,
      },
      data: {
        deleted: true,
        deletedAt: new Date(),
      },
    });
    await invalidateApiKey(key.keyHash);
  }
}
