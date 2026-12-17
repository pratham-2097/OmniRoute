import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useElysiaClient } from "@/providers/Eden";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import type { CatalogModel } from "../../../primary-backend/src/modules/catalogAdmin/models";

export function Admin() {
  const client = useElysiaClient();
  const cache = useQueryClient();
  const [kind, setKind] = useState<"models" | "providers" | "mappings">(
    "models",
  );
  const [id, setId] = useState("");
  const [body, setBody] = useState("");
  const catalog = useQuery({
    queryKey: ["admin-catalog"],
    queryFn: async () => {
      const result = await client.admin.catalog.get();
      if (result.error)
        throw Error(
          result.status === 403
            ? "Administrator access required"
            : "Unable to load catalog",
        );
      return result.data;
    },
  });
  const save = useMutation({
    mutationFn: async (remove: boolean) => {
      const route = client.admin[kind];
      if (remove) {
        if (!id) throw Error("Select a row first");
        const result = await route({ id }).delete();
        if (result.error)
          throw Error(
            "Delete failed. Rows referenced by request history must be retained.",
          );
      } else {
        // The admin API validates the JSON against the domain schema before writing.
        const data: unknown = JSON.parse(body);
        const result =
          kind === "models"
            ? id
              ? await client.admin
                  .models({ id })
                  .put(data as CatalogModel.Model)
              : await client.admin.models.post(data as CatalogModel.Model)
            : kind === "providers"
              ? id
                ? await client.admin
                    .providers({ id })
                    .put(data as CatalogModel.Provider)
                : await client.admin.providers.post(
                    data as CatalogModel.Provider,
                  )
              : id
                ? await client.admin
                    .mappings({ id })
                    .put(data as CatalogModel.Mapping)
                : await client.admin.mappings.post(
                    data as CatalogModel.Mapping,
                  );
        if (result.error)
          throw Error(
            "Save failed. Check required fields, unique slugs and referenced IDs.",
          );
      }
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ["admin-catalog"] });
      setId("");
      setBody("");
    },
  });
  const select = (
    row: NonNullable<typeof catalog.data>[typeof kind][number],
  ) => {
    setId(row.id);
    const { id: ignored, ...data } = row;
    if ("inputPriceMicrosPerMTok" in data) {
      const dollars = (value: string | null) =>
        value === null
          ? null
          : BigInt(value) / 1000000n +
            "." +
            (BigInt(value) % 1000000n).toString().padStart(6, "0");
      setBody(
        JSON.stringify(
          {
            modelId: Number(data.modelId),
            providerId: Number(data.providerId),
            upstreamModelId: data.upstreamModelId,
            priority: data.priority,
            enabled: data.enabled,
            inputPrice: dollars(data.inputPriceMicrosPerMTok),
            outputPrice: dollars(data.outputPriceMicrosPerMTok),
            cacheReadPrice: dollars(data.cacheReadPriceMicrosPerMTok),
            cacheWritePrice: dollars(data.cacheWritePriceMicrosPerMTok),
            supportsStreaming: data.supportsStreaming,
            supportsTools: data.supportsTools,
          },
          null,
          2,
        ),
      );
    } else
      setBody(
        JSON.stringify(
          "companyId" in data
            ? { ...data, companyId: Number(data.companyId) }
            : data,
          null,
          2,
        ),
      );
  };
  return (
    <DashboardLayout>
      <h1 className="mb-6 text-2xl font-bold">Admin catalog</h1>
      {catalog.isPending ? (
        <p>Loading catalog…</p>
      ) : catalog.isError ? (
        <p role="alert">{catalog.error.message}</p>
      ) : (
        <>
          <div className="mb-4 flex gap-2">
            {(["models", "providers", "mappings"] as const).map((tab) => (
              <Button
                key={tab}
                variant={tab === kind ? "default" : "outline"}
                onClick={() => {
                  setKind(tab);
                  setId("");
                  setBody("");
                  save.reset();
                }}
              >
                {tab}
              </Button>
            ))}
          </div>
          <Card>
            <CardHeader>
              <CardTitle>{kind}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="mb-4 text-sm text-muted-foreground">
                Select a row to edit, or enter a new record below. Prices are
                dollar strings per million tokens. Company IDs are listed below.
              </p>
              <div className="max-h-72 overflow-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Record</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {catalog.data[kind].map((row) => (
                      <tr key={row.id}>
                        <td>{row.id}</td>
                        <td>
                          {"name" in row ? row.name : row.upstreamModelId}
                        </td>
                        <td>
                          <Button variant="ghost" onClick={() => select(row)}>
                            Edit
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!catalog.data[kind].length && <p>No {kind} configured.</p>}
              <details className="my-4">
                <summary>Companies and required record fields</summary>
                <pre className="overflow-auto text-xs">
                  {JSON.stringify(catalog.data.companies, null, 2)}
                </pre>
                <p>
                  Models require name, slug, companyId, aliases and
                  contextWindow. Providers require name, slug, website, baseUrl,
                  kind, apiFormat and enabled. Mappings require modelId,
                  providerId, upstreamModelId, priority, enabled, inputPrice,
                  outputPrice, cacheReadPrice, cacheWritePrice,
                  supportsStreaming and supportsTools.
                </p>
              </details>
              <label htmlFor="catalog-id">
                Record ID (empty creates a new row)
              </label>
              <Input
                id="catalog-id"
                value={id}
                onChange={(e) => setId(e.target.value)}
                pattern="[1-9][0-9]*"
              />
              <label htmlFor="catalog-json">Record JSON</label>
              <Textarea
                id="catalog-json"
                rows={12}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
              <div className="mt-4 flex gap-2">
                <Button
                  disabled={save.isPending || !body}
                  onClick={() => save.mutate(false)}
                >
                  Save
                </Button>
                <Button
                  variant="destructive"
                  disabled={save.isPending || !id}
                  onClick={() => {
                    if (confirm("Delete this catalog row?")) save.mutate(true);
                  }}
                >
                  Delete
                </Button>
              </div>
              {save.isError && <p role="alert">{save.error.message}</p>}
              {save.isSuccess && <p role="status">Catalog saved.</p>}
            </CardContent>
          </Card>
        </>
      )}
    </DashboardLayout>
  );
}
