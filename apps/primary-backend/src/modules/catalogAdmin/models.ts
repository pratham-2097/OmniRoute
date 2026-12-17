import { t } from "elysia";
export namespace CatalogModel {
  const id = t.Integer({ minimum: 1 });
  const text = t.String({ minLength: 1 });
  export const dollars = t.String({
    pattern: "^[0-9]+(\\.[0-9]{1,6})?$",
    maxLength: 20,
  });
  export const model = t.Object({
    name: text,
    slug: text,
    companyId: id,
    aliases: t.Array(text),
    contextWindow: t.Union([t.Null(), id]),
  });
  export const provider = t.Object({
    name: text,
    slug: text,
    website: t.String({ format: "uri" }),
    baseUrl: t.String({ format: "uri" }),
    kind: t.Union([
      t.Literal("OPENAI"),
      t.Literal("ANTHROPIC"),
      t.Literal("GEMINI"),
      t.Literal("MISTRAL"),
      t.Literal("OPENROUTER"),
      t.Literal("OPENAI_COMPATIBLE"),
    ]),
    apiFormat: t.Union([
      t.Literal("OPENAI_CHAT"),
      t.Literal("ANTHROPIC_MESSAGES"),
      t.Literal("OPENAI_RESPONSES"),
    ]),
    enabled: t.Boolean(),
  });
  export const mapping = t.Object({
    modelId: id,
    providerId: id,
    upstreamModelId: text,
    priority: t.Integer({ minimum: 0 }),
    enabled: t.Boolean(),
    inputPrice: dollars,
    outputPrice: dollars,
    cacheReadPrice: t.Union([dollars, t.Null()]),
    cacheWritePrice: t.Union([dollars, t.Null()]),
    supportsStreaming: t.Boolean(),
    supportsTools: t.Boolean(),
  });
  export const error = t.Object({ message: t.String() });
  export const ok = t.Object({ id: t.String() });
  export const params = t.Object({
    id: t.String({ pattern: "^[1-9][0-9]*$" }),
  });
  export const catalog = t.Object({
    companies: t.Array(
      t.Object({ id: t.String(), name: t.String(), website: t.String() }),
    ),
    models: t.Array(
      t.Intersect([
        t.Omit(model, ["companyId"]),
        t.Object({ id: t.String(), companyId: t.String() }),
      ]),
    ),
    providers: t.Array(t.Intersect([provider, t.Object({ id: t.String() })])),
    mappings: t.Array(
      t.Object({
        id: t.String(),
        modelId: t.String(),
        providerId: t.String(),
        upstreamModelId: t.String(),
        priority: t.Integer(),
        enabled: t.Boolean(),
        inputPriceMicrosPerMTok: t.String(),
        outputPriceMicrosPerMTok: t.String(),
        cacheReadPriceMicrosPerMTok: t.Union([t.String(), t.Null()]),
        cacheWritePriceMicrosPerMTok: t.Union([t.String(), t.Null()]),
        supportsStreaming: t.Boolean(),
        supportsTools: t.Boolean(),
      }),
    ),
  });
  export type Model = typeof model.static;
  export type Provider = typeof provider.static;
  export type Mapping = typeof mapping.static;
}
