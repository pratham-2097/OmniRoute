import type {
  ApiKey,
  User,
} from "../../../../packages/db/generated/prisma/client";
export interface GatewayContext {
  apiKey: ApiKey;
  user: User;
  requestId: string;
}
