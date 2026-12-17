import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useElysiaClient } from "@/providers/Eden";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatUsd } from "shared/money";
export function Usage() {
  const client = useElysiaClient();
  const [filter, setFilter] = useState("");
  const [cursor, setCursor] = useState<string | undefined>();
  const [selected, setSelected] = useState("");
  const list = useQuery({
    queryKey: ["usage", filter, cursor],
    queryFn: async () => {
      const result = await client.usage.conversations.get({
        query: { apiKeyId: filter || undefined, cursor },
      });
      if (result.error) throw new Error("Unable to load usage");
      return result.data;
    },
  });
  const detail = useQuery({
    queryKey: ["usage-detail", selected],
    enabled: !!selected,
    queryFn: async () => {
      const result = await client.usage.conversations({ id: selected }).get();
      if (result.error) throw new Error("Unable to load request");
      return result.data;
    },
  });
  return (
    <DashboardLayout>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">Usage</h1>
        <Input
          aria-label="Filter by API key ID"
          placeholder="API key ID (optional)"
          type="number"
          min="1"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
            setCursor(undefined);
          }}
        />
        {list.isError && <p role="alert">{list.error.message}</p>}
        <Card>
          <CardContent className="pt-6 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Model</th>
                  <th>Tokens in/out</th>
                  <th>Cost</th>
                  <th>Status</th>
                  <th>Request</th>
                </tr>
              </thead>
              <tbody>
                {list.data?.conversations.map((row) => (
                  <tr key={row.id}>
                    <td>{new Date(row.createdAt).toLocaleString()}</td>
                    <td>{row.servedModel ?? row.requestedModel}</td>
                    <td>
                      {row.inputTokens}/{row.outputTokens}
                    </td>
                    <td>{formatUsd(BigInt(row.costMicros))}</td>
                    <td>{row.status}</td>
                    <td>
                      <Button
                        variant="ghost"
                        onClick={() => setSelected(row.id)}
                      >
                        Details
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.isPending && <p>Loading…</p>}
            {list.data?.conversations.length === 0 && <p>No requests yet.</p>}
          </CardContent>
        </Card>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => setCursor(undefined)}
            disabled={!cursor}
          >
            First page
          </Button>
          <Button
            onClick={() => setCursor(list.data?.nextCursor ?? undefined)}
            disabled={!list.data?.nextCursor}
          >
            Next page
          </Button>
        </div>
        {selected && (
          <Card>
            <CardHeader>
              <CardTitle>Request detail</CardTitle>
            </CardHeader>
            <CardContent>
              {detail.isPending ? (
                "Loading…"
              ) : detail.isError ? (
                detail.error.message
              ) : (
                <>
                  <pre className="overflow-auto whitespace-pre-wrap text-xs">
                    {JSON.stringify(detail.data, null, 2)}
                  </pre>
                  {detail.data?.recording &&
                    !detail.data.recording.redacted && (
                      <p className="text-amber-500">
                        This opt-in recording has not been redacted.
                      </p>
                    )}
                </>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
