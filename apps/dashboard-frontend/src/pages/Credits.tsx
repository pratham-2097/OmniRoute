import { formatUsd } from "shared/money";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useElysiaClient } from "@/providers/Eden";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function Credits() {
  const client = useElysiaClient();
  const queryClient = useQueryClient();
  const profile = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const result = await client.auth.me.get();
      if (result.error) throw new Error("Unable to load balance");
      return result.data;
    },
  });
  const grant = useMutation({
    mutationFn: async (body: {
      userId: number;
      amount: string;
      note: string;
    }) => {
      const result = await client.admin.credits.grant.post(body);
      if (result.error) throw new Error("Unable to grant credits");
      return result.data;
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["auth", "me"] }),
  });
  return (
    <DashboardLayout>
      <div className="space-y-8">
        <h1 className="text-2xl font-bold tracking-tight">Credits</h1>
        <Card className="bg-card/30 border-border/50">
          <CardHeader>
            <CardTitle>Account balance</CardTitle>
          </CardHeader>
          <CardContent>
            {profile.isPending
              ? "Loading…"
              : profile.isError
                ? "Unable to load balance"
                : formatUsd(BigInt(profile.data?.credits ?? "0"))}
          </CardContent>
        </Card>
        {profile.data?.role === "ADMIN" && (
          <Card className="bg-card/30 border-border/50">
            <CardHeader>
              <CardTitle>Grant credits</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  grant.mutate({
                    userId: Number(data.get("userId")),
                    amount: String(data.get("amount")),
                    note: String(data.get("note")),
                  });
                }}
              >
                <Label htmlFor="grant-user">User ID</Label>
                <Input
                  id="grant-user"
                  name="userId"
                  type="number"
                  min="1"
                  required
                />
                <Label htmlFor="grant-amount">Amount in micro-dollars</Label>
                <Input
                  id="grant-amount"
                  name="amount"
                  type="number"
                  min="1"
                  max="999999999999999999"
                  required
                />
                <Label htmlFor="grant-note">Reason</Label>
                <Input id="grant-note" name="note" required maxLength={500} />
                <Button disabled={grant.isPending}>Grant credits</Button>
                {grant.isSuccess && <p role="status">Credits granted.</p>}
                {grant.isError && <p role="alert">{grant.error.message}</p>}
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
