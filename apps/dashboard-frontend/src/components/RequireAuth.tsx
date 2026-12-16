import { useQuery } from "@tanstack/react-query";
import { Navigate, Outlet } from "react-router";
import { useElysiaClient } from "../providers/Eden";
export function RequireAuth() {
  const client = useElysiaClient();
  const query = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const result = await client.auth.me.get();
      if (result.error) throw new Error(String(result.status));
      return result.data;
    },
    retry: false,
  });
  if (query.isPending) return <p>Loading…</p>;
  if (query.error?.message === "401") return <Navigate to="/signin" replace />;
  if (query.isError) return <p>Unable to load your account.</p>;
  return <Outlet />;
}
