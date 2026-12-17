import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { client, useElysiaClient } from "@/providers/Eden";
import { formatUsd } from "shared/money";
import type { LogsService } from "../../../primary-backend/src/modules/logs/service";
type Result = NonNullable<Awaited<ReturnType<typeof LogsService.list>>>;
export function Logs() {
  const api = useElysiaClient(),
    [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<Result["rows"][number]>();
  const sheet = useRef<HTMLDialogElement>(null);
  const tab = params.get("tab") ?? "requests";
  const query = useQuery({
    queryKey: ["logs", params.toString()],
    queryFn: async () => {
      const r = await api.logs.get({
        query: {
          model: params.get("model") || undefined,
          provider: params.get("provider") || undefined,
          status: params.get("status") || undefined,
          free: params.has("free") ? params.get("free") === "true" : undefined,
          cursor: params.get("cursor") || undefined,
        },
      });
      if (r.error) throw Error("Unable to load logs");
      return r.data as Result;
    },
  });
  const detail = useQuery({
    queryKey: ["log-recording", selected?.id],
    enabled: !!selected,
    queryFn: async () => {
      const r = await api.usage.conversations({ id: selected!.id }).get();
      if (r.error) throw Error("Unable to load recording");
      return r.data;
    },
  });
  const update = (k: string, v: string) =>
    setParams((old) => {
      v ? old.set(k, v) : old.delete(k);
      old.delete("cursor");
      return old;
    });
  const rows = query.data?.rows ?? [];
  const displayRows =
    tab === "attempts"
      ? rows.flatMap<Result["rows"][number]>((row) => {
          if (!Array.isArray(row.attemptDetails) || !row.attemptDetails.length)
            return [row];
          return row.attemptDetails
            .filter(
              (
                a,
              ): a is {
                provider: string;
                model: string;
                status: number;
                latencyMs: number;
                reason: string;
              } =>
                !!a &&
                typeof a === "object" &&
                !Array.isArray(a) &&
                typeof a.provider === "string" &&
                typeof a.model === "string" &&
                typeof a.status === "number" &&
                typeof a.latencyMs === "number" &&
                typeof a.reason === "string",
            )
            .map((a) => ({
              ...row,
              provider: a.provider,
              servedModel: a.model,
              latencyMs: a.latencyMs,
            }));
        })
      : rows;
  const volumes = Object.entries(
    rows.reduce<Record<string, number>>((a, r) => {
      const d = new Date(r.createdAt).toISOString().slice(0, 10);
      a[d] = (a[d] ?? 0) + 1;
      return a;
    }, {}),
  );
  return (
    <DashboardLayout>
      <h1 className="mb-6 text-2xl font-bold">Logs</h1>
      <div className="mb-4 flex gap-2">
        {["requests", "attempts", "sessions"].map((t) => (
          <Button
            key={t}
            variant={tab === t ? "default" : "outline"}
            onClick={() => update("tab", t)}
          >
            {t}
          </Button>
        ))}
      </div>
      <div className="mb-4 grid gap-2 sm:grid-cols-4">
        {["model", "provider", "status"].map((k) => (
          <Input
            key={k}
            aria-label={k}
            placeholder={k}
            value={params.get(k) ?? ""}
            onChange={(e) => update(k, e.target.value)}
          />
        ))}
        <select
          className="rounded border bg-background p-2"
          aria-label="Free or paid"
          value={params.get("free") ?? ""}
          onChange={(e) => update("free", e.target.value)}
        >
          <option value="">Free and paid</option>
          <option value="true">Free</option>
          <option value="false">Paid</option>
        </select>
      </div>
      <Card>
        <CardContent className="overflow-x-auto pt-6">
          {query.isPending ? (
            <p>Loading logs…</p>
          ) : query.isError ? (
            <button onClick={() => query.refetch()}>
              Unable to load logs. Retry
            </button>
          ) : (
            <>
              <p className="mb-3 text-xs text-muted-foreground">
                Request volume on this page
              </p>
              <div
                className="mb-4 flex h-20 items-end gap-2"
                aria-label="Request volume histogram"
              >
                {volumes.map(([day, count]) => (
                  <div
                    key={day}
                    className="flex-1 bg-primary/40 text-center text-xs"
                    style={{
                      height: Math.max(
                        15,
                        (count / Math.max(...volumes.map((v) => v[1]))) * 80,
                      ),
                    }}
                    title={day + ": " + count}
                  >
                    {count}
                  </div>
                ))}
              </div>
              {tab === "sessions" ? (
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      <th>Key</th>
                      <th>Requests on this page</th>
                      <th>Spend</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...new Set(rows.map((r) => r.apiKeyId))].map((id) => (
                      <tr key={id}>
                        <td>{id}</td>
                        <td>{rows.filter((r) => r.apiKeyId === id).length}</td>
                        <td>
                          {formatUsd(
                            rows
                              .filter((r) => r.apiKeyId === id)
                              .reduce((n, r) => n + BigInt(r.costMicros), 0n),
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      {[
                        "Time",
                        "Model",
                        "Provider",
                        "Tokens in/out",
                        "Cost",
                        "Latency",
                        "Status",
                        "Key",
                        "Details",
                      ].map((h) => (
                        <th key={h} className="p-2">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {displayRows.map((row, index) => (
                      <tr key={row.id + "-" + index} className="border-t">
                        <td>{new Date(row.createdAt).toLocaleString()}</td>
                        <td>{row.servedModel ?? row.requestedModel}</td>
                        <td>{row.provider ?? "Unavailable"}</td>
                        <td>
                          {row.inputTokens}/{row.outputTokens}
                        </td>
                        <td>{formatUsd(BigInt(row.costMicros))}</td>
                        <td>{row.latencyMs} ms</td>
                        <td>{row.status}</td>
                        <td>{row.apiKeyId}</td>
                        <td>
                          <Button
                            variant="ghost"
                            onClick={() => {
                              setSelected(row);
                              sheet.current?.showModal();
                            }}
                          >
                            Details
                          </Button>
                          {tab === "attempts" && (
                            <pre className="text-xs">
                              {JSON.stringify(
                                row.attemptDetails ??
                                  "Attempt details were not recorded",
                                null,
                                2,
                              )}
                            </pre>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {!rows.length && <p>No matching requests.</p>}
              <Button
                disabled={!params.has("cursor")}
                onClick={() => update("cursor", "")}
              >
                First page
              </Button>
              <Button
                disabled={!query.data?.nextCursor}
                onClick={() =>
                  setParams((p) => {
                    p.set("cursor", query.data!.nextCursor!);
                    return p;
                  })
                }
              >
                Next page
              </Button>
            </>
          )}
        </CardContent>
      </Card>
      <dialog
        ref={sheet}
        className="ml-auto h-dvh max-h-dvh w-full max-w-xl overflow-auto border-l bg-background p-6 text-foreground"
      >
        <Button variant="outline" onClick={() => sheet.current?.close()}>
          Close
        </Button>
        <h2 className="my-4 text-xl">Request details</h2>
        {selected && (
          <>
            <p>{selected.id}</p>
            <p>
              {selected.latencyMs} ms · TTFT {selected.ttftMs ?? "unavailable"}{" "}
              · {selected.costMicros} µUSD
            </p>
            <h3 className="mt-4">Provider attempts</h3>
            <pre className="overflow-auto text-xs">
              {JSON.stringify(
                selected.attemptDetails ?? "Not recorded for this request",
                null,
                2,
              )}
            </pre>
            <h3 className="mt-4">Gateway headers</h3>
            <pre className="overflow-auto text-xs">
              {JSON.stringify(
                selected.gatewayHeaders ?? "Not recorded for this request",
                null,
                2,
              )}
            </pre>
            {detail.isPending ? (
              <p>Loading recording…</p>
            ) : detail.isError ? (
              <p>Recording unavailable</p>
            ) : detail.data?.recording ? (
              <>
                <pre className="overflow-auto text-xs">
                  {JSON.stringify(detail.data.recording.content, null, 2)}
                </pre>
                <Button
                  onClick={() =>
                    navigator.clipboard.writeText(
                      JSON.stringify(detail.data!.recording!.content, null, 2),
                    )
                  }
                >
                  Copy recording JSON
                </Button>
              </>
            ) : (
              <p className="mt-4">No active recording for this request.</p>
            )}
          </>
        )}
      </dialog>
    </DashboardLayout>
  );
}
