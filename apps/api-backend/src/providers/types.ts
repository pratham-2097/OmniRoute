import type { ApiFormat, ProviderKind } from "db";
export interface UpstreamTarget {
  local?: boolean;
  mappingId: number;
  providerId: number;
  providerSlug: string;
  kind: ProviderKind;
  baseUrl: string;
  upstreamModelId: string;
  credential: { id: string; secret: string };
  prices: Prices;
}
export interface Prices {
  inputMicrosPerMTok: bigint;
  outputMicrosPerMTok: bigint;
  cacheReadMicrosPerMTok: bigint | null;
  cacheWriteMicrosPerMTok: bigint | null;
}
export interface NormalizedUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  estimated: boolean;
}
export interface GatewayRequest {
  client?: import("db").ClientKind;
  attemptDetails?: {
    provider: string;
    model: string;
    status: number;
    latencyMs: number;
    reason: string;
  }[];
  preferFree?: boolean;
  requestId: string;
  endpoint:
    | "/v1/chat/completions"
    | "/v1/messages"
    | "/v1/messages/count_tokens"
    | "/v1/responses";
  clientFormat: ApiFormat;
  rawBody: ArrayBuffer;
  json: unknown;
  headers: Headers;
  stream: boolean;
  signal: AbortSignal;
}
export type AdapterResult =
  | { kind: "passthrough"; response: Response }
  | { kind: "translated"; response: Response; usage: Promise<NormalizedUsage> }
  | {
      kind: "json";
      status: number;
      headers: Headers;
      body: unknown;
      usage: NormalizedUsage;
    };
export interface ProviderAdapter {
  readonly kind: ProviderKind;
  readonly nativeFormat: ApiFormat;
  supports(clientFormat: ApiFormat): boolean;
  send(
    req: GatewayRequest,
    target: UpstreamTarget,
    timeouts: Timeouts,
  ): Promise<AdapterResult>;
  usageFromEvent(event: {
    event?: string;
    data: string;
  }): Partial<NormalizedUsage> | null;
  usageFromJson(body: unknown): NormalizedUsage | null;
  classify(
    status: number,
    headers: Headers,
  ): "retry_same" | "fallback" | "fatal";
}
export interface Timeouts {
  firstByteMs: number;
  idleMs: number;
  totalMs: number;
}
