import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useElysiaClient } from "@/providers/Eden";
export function Settings() {
  const client = useElysiaClient(),
    cache = useQueryClient(),
    navigate = useNavigate();
  const [password, setPassword] = useState("");
  const exportData = useMutation({
    mutationFn: async () => {
      const r = await client.me.export.get();
      if (r.error) throw Error("Export failed");
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(r.data, null, 2)], {
          type: "application/json",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "omniroute-export.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
  const remove = useMutation({
    mutationFn: async () => {
      const r = await client.me.data.delete({ password });
      if (r.error) throw Error("Delete failed. Check your password.");
    },
    onSuccess: () => {
      cache.clear();
      navigate("/signup");
    },
  });
  return (
    <DashboardLayout>
      <h1 className="mb-6 text-2xl font-bold">Settings</h1>
      <Card>
        <CardHeader>
          <CardTitle>Your data</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button
            onClick={() => exportData.mutate()}
            disabled={exportData.isPending}
          >
            Download export
          </Button>
          {exportData.isError && <p role="alert">{exportData.error.message}</p>}
          <p>
            Delete your account, request history, recordings, ledger and API
            keys permanently. Provider credentials belong to the installation
            and remain under administrator control.
          </p>
          <label htmlFor="delete-password">Confirm your password</label>
          <Input
            id="delete-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button
            variant="destructive"
            disabled={!password || remove.isPending}
            onClick={() => {
              if (confirm("Permanently delete your account and all its data?"))
                remove.mutate();
            }}
          >
            Delete my data
          </Button>
          {remove.isError && <p role="alert">{remove.error.message}</p>}
        </CardContent>
      </Card>
    </DashboardLayout>
  );
}
