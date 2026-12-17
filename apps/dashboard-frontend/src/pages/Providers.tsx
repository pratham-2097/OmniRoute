import { useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useElysiaClient } from "@/providers/Eden";
export function Providers() {
  const client = useElysiaClient(),
    cache = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, select] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ["providers-management"],
    queryFn: async () => {
      const me = await client.auth.me.get();
      if (me.error) throw Error("Could not load your account");
      if (me.data.role !== "ADMIN") return null;
      const [catalog, health, keys] = await Promise.all([
        client.admin.catalog.get(),
        client.health.providers.get(),
        client.admin["provider-credentials"].get(),
      ]);
      if (catalog.error || health.error || keys.error)
        throw Error("Could not load providers");
      return {
        ...catalog.data,
        health: health.data.providers,
        keys: keys.data.credentials,
      };
    },
  });
  async function save(
    action: () => Promise<{ error: unknown }>,
    done?: () => void,
  ) {
    setBusy(true);
    setError("");
    try {
      if ((await action()).error) throw Error();
      done?.();
      await cache.invalidateQueries({ queryKey: ["providers-management"] });
    } catch {
      setError("Could not save provider changes. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const data = query.data;
  return (
    <DashboardLayout>
      <p className="mb-4 text-sm text-muted-foreground">
        Bring your own provider key. Free keys are never pooled, shared across
        users or resold.
      </p>
      <h1 className="text-2xl font-semibold mb-6">Providers</h1>
      {query.isPending ? (
        <div role="status" className="animate-pulse bg-muted rounded p-6">
          Loading providers…
        </div>
      ) : query.isError ? (
        <p role="alert">
          {query.error.message}{" "}
          <Button onClick={() => query.refetch()}>Retry</Button>
        </p>
      ) : !data ? (
        <p>Provider credentials are managed by your administrator.</p>
      ) : !data.providers.length ? (
        <p>No providers configured.</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.providers.map((p) => {
            const { id, ...body } = p;
            const states = data.health.filter((h) => h.provider === p.slug);
            return (
              <Card key={id}>
                <CardHeader>
                  <CardTitle>{p.name}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p>
                    {p.enabled ? "Enabled" : "Disabled"} ·{" "}
                    {data.mappings.filter((m) => m.providerId === id).length}{" "}
                    model mappings
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {states.length
                      ? states.map((h) => (
                          <span key={h.credentialId} className="block">
                            <span
                              aria-hidden
                              className={
                                h.state === "closed"
                                  ? "text-emerald-500"
                                  : "text-amber-500"
                              }
                            >
                              ●{" "}
                            </span>
                            {h.label} · {h.state.replace("_", "-")}
                          </span>
                        ))
                      : "No active credentials"}
                  </p>
                  {data.keys
                    .filter((k) => k.provider.id === id)
                    .map((k) => (
                      <p key={k.id} className="font-mono text-xs">
                        {k.label} · ••••{k.last4}
                      </p>
                    ))}
                  <div className="flex gap-2">
                    {p.slug === "ollama" && (
                      <Button
                        disabled={busy}
                        onClick={() =>
                          save(() =>
                            client.admin
                              .providers({ id })
                              ["refresh-models"].post(),
                          )
                        }
                      >
                        Refresh models
                      </Button>
                    )}
                    <Button
                      onClick={() => {
                        setError("");
                        select(id);
                        dialog.current?.showModal();
                      }}
                    >
                      Add key
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        save(() =>
                          client.admin
                            .providers({ id })
                            .put({ ...body, enabled: !p.enabled }),
                        )
                      }
                    >
                      {p.enabled ? "Disable" : "Enable"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      {error && !dialog.current?.open && <p role="alert">{error}</p>}
      <dialog
        ref={dialog}
        aria-labelledby="add-provider"
        className="fixed inset-0 m-auto w-96 max-w-full rounded border bg-card text-card-foreground p-6 backdrop:bg-black/60"
        onClose={(e) => e.currentTarget.querySelector("form")?.reset()}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            void save(
              () =>
                client.admin["provider-credentials"].post({
                  providerId: Number(selected),
                  label: String(form.get("label")),
                  secret: String(form.get("secret")),
                }),
              () => dialog.current?.close(),
            );
          }}
        >
          <h2 id="add-provider" className="font-semibold">
            Add provider key
          </h2>
          <label>
            Label
            <Input name="label" required />
          </label>
          <label>
            Provider key
            <Input
              name="secret"
              autoComplete="off"
              type="password"
              required
              minLength={4}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <Button disabled={busy}>Save key</Button>{" "}
          <Button
            type="button"
            variant="outline"
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </Button>
        </form>
      </dialog>
    </DashboardLayout>
  );
}
