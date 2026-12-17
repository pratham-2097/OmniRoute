import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import {
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  flexRender,
  type ColumnDef,
} from "@tanstack/react-table";
import { formatUsd } from "shared/money";
import { DashboardLayout } from "@/components/DashboardLayout";
import { useElysiaClient, client } from "@/providers/Eden";

type Row = NonNullable<
  Awaited<ReturnType<typeof client.usage.breakdown.get>>["data"]
>[number];
type Group = "model" | "provider" | "key";
const colors = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "#64748b",
  "#b277aa",
  "#977652",
  "#718776",
];
function totals(rows: Row[]) {
  return rows.reduce(
    (a, r) => ({
      spend: a.spend + BigInt(r.micros),
      requests: a.requests + r.requests,
      tokens: a.tokens + r.input + r.output,
      latency: a.latency + r.latency,
      errors: a.errors + (r.status === "OK" ? 0 : r.requests),
    }),
    { spend: 0n, requests: 0, tokens: 0, latency: 0, errors: 0 },
  );
}
type Summary = ReturnType<typeof totals> & { name: string };
const columns: ColumnDef<Summary>[] = [
  { accessorKey: "name", header: "Group" },
  {
    accessorKey: "spend",
    header: "Spend",
    cell: (i) => formatUsd(i.row.original.spend),
  },
  { accessorKey: "requests", header: "Requests" },
  { accessorKey: "tokens", header: "Tokens" },
];
function Breakdown({ rows, group }: { rows: Row[]; group: Group }) {
  const data = useMemo(
    () =>
      [...new Set(rows.map((r) => r[group]))].map((name) => ({
        name,
        ...totals(rows.filter((r) => r[group] === name)),
      })),
    [rows, group],
  );
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    initialState: { sorting: [{ id: "spend", desc: true }] },
  });
  return (
    <div className="surface">
      <h2>Breakdown by {group}</h2>
      <table>
        <thead>
          <tr>
            {table.getFlatHeaders().map((h) => (
              <th key={h.id}>
                <button onClick={h.column.getToggleSortingHandler()}>
                  {String(h.column.columnDef.header)} ↕
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.getRowModel().rows.map((r) => (
            <tr key={r.id}>
              {r.getVisibleCells().map((c) => (
                <td key={c.id}>
                  {flexRender(c.column.columnDef.cell, c.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Chart({
  title,
  rows,
  series,
  value,
  money = false,
}: {
  title: string;
  rows: Row[];
  series: string[];
  value: (row: Row, name: string) => number;
  money?: boolean;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const dates = [...new Set(rows.map((r) => r.date))].sort();
  const data = dates.map((date) =>
    Object.fromEntries([
      ["date", date],
      ...series.map((name, i) => [
        "s" + i,
        rows
          .filter((r) => r.date === date)
          .reduce((sum, r) => sum + value(r, name), 0),
      ]),
    ]),
  );
  return (
    <section className="surface">
      <h2>{title}</h2>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="date" tick={{ fontSize: 10 }} />
            <YAxis width={55} tick={{ fontSize: 10 }} />
            <Tooltip
              contentStyle={{
                background: "var(--popover)",
                borderColor: "var(--border)",
              }}
              formatter={(v) =>
                money ? formatUsd(BigInt(String(v))) : String(v)
              }
            />
            <Legend
              onClick={(p) =>
                setHidden((old) =>
                  old.includes(String(p.value))
                    ? old.filter((v) => v !== p.value)
                    : [...old, String(p.value)],
                )
              }
            />
            {series.map((name, i) => (
              <Bar
                key={name}
                dataKey={"s" + i}
                name={name}
                stackId="total"
                hide={hidden.includes(name)}
                fill={colors[i % colors.length]}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
export function Dashboard() {
  const api = useElysiaClient();
  const [params, setParams] = useSearchParams();
  const range = params.get("range") ?? "7d",
    group = (["model", "provider", "key"].find((v) => v === params.get("by")) ??
      "model") as Group;
  const [now] = useState(() => Date.now());
  const end =
    range === "custom" ? Date.parse(params.get("to") ?? "") + 86400000 : now;
  const start =
    range === "custom"
      ? Date.parse(params.get("from") ?? "")
      : end - (range === "30d" ? 30 : range === "1d" ? 1 : 7) * 86400000;
  const valid =
    Number.isFinite(end - start) &&
    end > start &&
    end - start <= 366 * 86400000;
  const query = useQuery({
    queryKey: ["activity", start, end],
    enabled: valid,
    queryFn: async () => {
      const load = async (from: number, to: number) => {
        const res = await api.usage.breakdown.get({
          query: {
            from: new Date(from).toISOString(),
            to: new Date(to).toISOString(),
            bucket: range === "1d" ? "hour" : "day",
          },
        });
        if (res.error) throw Error("Could not load activity");
        return res.data;
      };
      return Promise.all([load(start, end), load(2 * start - end, start)]);
    },
  });
  const health = useQuery({
    queryKey: ["activity-health"],
    queryFn: async () => {
      const me = await api.auth.me.get();
      if (me.data?.role !== "ADMIN") return [];
      const h = await api.health.providers.get();
      if (h.error) throw Error();
      return h.data.providers;
    },
  });
  const update = (k: string, v: string) =>
    setParams((p) => {
      p.set(k, v);
      return p;
    });
  const [rows = [], prior = []] = query.data ?? [];
  const metrics = (v: ReturnType<typeof totals>) => [
    v.spend,
    BigInt(v.requests),
    BigInt(v.tokens),
    BigInt(Math.round(v.latency / (v.requests || 1))),
    BigInt(Math.round((100 * v.errors) / (v.requests || 1))),
  ];
  const current = metrics(totals(rows)),
    before = metrics(totals(prior));
  const ranks = [...new Set(rows.map((r) => r[group]))].sort((a, b) => {
    const x = totals(rows.filter((r) => r[group] === a)).spend,
      y = totals(rows.filter((r) => r[group] === b)).spend;
    return x === y ? 0 : x > y ? -1 : 1;
  });
  const series = ranks.slice(0, 8);
  return (
    <DashboardLayout>
      <div className="page-head">
        <h1>Activity</h1>
        <select
          aria-label="Group by"
          value={group}
          onChange={(e) => update("by", e.target.value)}
        >
          {["model", "provider", "key"].map((x) => (
            <option key={x} value={x}>
              By {x}
            </option>
          ))}
        </select>
      </div>
      {range === "custom" && (
        <div className="flex gap-3">
          {["from", "to"].map((k) => (
            <label key={k}>
              {k}{" "}
              <input
                type="date"
                value={params.get(k) ?? ""}
                onChange={(e) => update(k, e.target.value)}
              />
            </label>
          ))}
        </div>
      )}
      {!valid ? (
        <p>Choose a date range up to one year.</p>
      ) : query.isError ? (
        <button onClick={() => query.refetch()}>
          Could not load activity. Retry
        </button>
      ) : query.isPending ? (
        <p className="skeleton">Loading activity…</p>
      ) : (
        <>
          <div className="metric-grid">
            {["Spend", "Requests", "Tokens", "Avg latency", "Error rate"].map(
              (label, i) => {
                const diff = current[i]! - before[i]!;
                const fmt = (v: bigint) =>
                  i === 0
                    ? formatUsd(v)
                    : v.toLocaleString() +
                      (i === 3 ? " ms" : i === 4 ? "%" : "");
                return (
                  <section className="surface" key={label}>
                    <small>{label}</small>
                    <strong>{fmt(current[i]!)}</strong>
                    <small>
                      {diff > 0n ? "+" : ""}
                      {fmt(diff)} vs previous
                    </small>
                  </section>
                );
              },
            )}
          </div>
          {rows.length ? (
            <div className="grid gap-4">
              <Chart
                title="Spend over time · µUSD"
                rows={rows}
                series={ranks.length > 8 ? [...series, "Other"] : series}
                money
                value={(r, n) =>
                  r[group] === n ||
                  (n === "Other" && !series.includes(r[group]))
                    ? Number(BigInt(r.micros))
                    : 0
                }
              />
              <div className="grid gap-4 xl:grid-cols-2">
                <Chart
                  title="Token volume"
                  rows={rows}
                  series={["Input", "Output", "Cached"]}
                  value={(r, n) =>
                    n === "Input"
                      ? r.input
                      : n === "Output"
                        ? r.output
                        : r.cached
                  }
                />
                <Chart
                  title="Requests by status"
                  rows={rows}
                  series={[...new Set(rows.map((r) => r.status))]}
                  value={(r, n) => (r.status === n ? r.requests : 0)}
                />
              </div>
              <Breakdown rows={rows} group={group} />
            </div>
          ) : (
            <section className="surface">
              <h2>No requests in this period</h2>
              <Link to="/api-keys">Manage keys</Link>
            </section>
          )}
        </>
      )}
      {health.data?.length ? (
        <section className="surface mt-4">
          <h2>Provider health</h2>
          {health.data.map((h) => (
            <span className="mr-4" key={h.credentialId}>
              {h.provider} · {h.state}
            </span>
          ))}
        </section>
      ) : null}
    </DashboardLayout>
  );
}
