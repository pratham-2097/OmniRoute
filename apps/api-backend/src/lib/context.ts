export interface GatewayContext {
  apiKey: { id: number; rpmLimit: number | null };
  user: { id: number };
  requestId: string;
}
