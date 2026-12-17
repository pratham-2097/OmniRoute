import { loadEnv, dashboardEnvSchema } from "../packages/shared/src/env";
const env = loadEnv(dashboardEnvSchema);
const root = new URL("../apps/dashboard-frontend/dist/", import.meta.url)
  .pathname;
const routes: Record<string, Response> = {};
for (const path of new Bun.Glob("**/*").scanSync({
  cwd: root,
  onlyFiles: true,
})) {
  if (!path.endsWith(".map"))
    routes[`/${path}`] = new Response(Bun.file(`${root}${path}`));
}
const index = new Response(Bun.file(`${root}index.html`));
Bun.serve({
  port: env.DASHBOARD_PORT,
  routes: { ...routes, "/": index, "/*": index },
});
