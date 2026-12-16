import { treaty } from "@elysiajs/eden";
import type { App } from "app";
import { createContext, useContext } from "react";

const adminUrl = process.env.BUN_PUBLIC_ADMIN_API_URL;
if (!adminUrl)
  throw new Error("Missing environment variable: BUN_PUBLIC_ADMIN_API_URL");
export const client = treaty<App>(adminUrl, {
  fetch: {
    credentials: "include",
  },
});

const ElysiaClientContext = createContext(client);

export const ElysiaClientContextProvider = ElysiaClientContext.Provider;
export const useElysiaClient = () => {
  const client = useContext(ElysiaClientContext);
  return client;
};
