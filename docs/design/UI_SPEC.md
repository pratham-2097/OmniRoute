Deferred: not in use until after M2.

# Dashboard UI spec (build instructions)

Read together with `docs/design/DESIGN.md` (layout and pages) and `docs/design/preview-reference.html` (look and feel only, hardcoded mock).

## 0. Fix first (found in manual testing)
1. Remove every leftover "OpenRouter" string in the UI. Use one central brand name from `packages/shared`.
2. Signup must sign the user in automatically, or redirect to Sign in with a clear "account created" message. Say in the commit which one you chose.
3. Build the Providers page (it did not exist).

## 1. Build order (one commit per page)
Shell and theme, Activity, Logs (M2-12 UI), Models, Providers, Keys, Credits, Settings, admin Catalog (M2-05 UI), then Landing, Signin, Signup.

Also: a dev-only `seed:demo` script that fills about 30 days of realistic fake usage so charts are not empty. It refuses non-dev databases with the same check as `dev:bootstrap`.

## 2. OpenRouter as the main inspiration
Study these pages and match layout, density and chart style. Do not copy their logo, name, text, colors or icons.
- Activity: https://openrouter.ai/activity
- Logs: https://openrouter.ai/logs
- Models: https://openrouter.ai/models
- Rankings (chart style): https://openrouter.ai/rankings
- API keys: https://openrouter.ai/settings/keys
- Credits: https://openrouter.ai/settings/credits

If a page needs login or is blocked, use `DESIGN.md` and `preview-reference.html` and say so in the report.

What to take, page by page:
- **Overall:** dark-first, quiet and dense. Whitespace, thin 1px borders, small muted labels, tabular monospace numbers, one accent color. No gradients on surfaces, no heavy shadows, no emoji.
- **Activity:** KPI cards (Spend, Requests, Tokens, Avg latency) with a delta against the previous period. Stacked bar chart of spend per day split by model, with a tooltip listing every model. Tokens per day and requests by status. Date range (1D, 7D, 30D, custom) and a "group by model / provider / key" switch. Sortable breakdown tables. Our own cards: "Saved by free models and fallback" and a provider-health strip.
- **Logs:** dense table (time, model, provider, tokens in/out, cost, latency, status pill, key). Filters and search in the URL. Row click opens a right-side Sheet: provider waterfall (each attempt, fallback reason, timing), `x-omniroute-*` headers, cost math, transcript only if recording was on.
- **Models:** searchable grid or table, left filters (provider, context length, price, free only), price per 1M tokens, detail panel.
- **Keys:** name, prefix and last 4 only, created, last used, enabled toggle, spend. Create dialog shows the full key once with copy button and warning.
- **Credits:** balance in large numerals, ledger history table, admin-only grant form.
- **Providers (ours):** card per provider with status, breaker state (closed, open, half-open) as a dot plus text, models count, add-key dialog that never shows the key again after saving, enable toggle.
- **Shell:** collapsible left sidebar (Activity, Logs, Models, Providers, Keys, Credits, Settings; admin-only Catalog and Health; hidden slots for Runs, Guard, Replay), top bar with date range and account menu, Cmd+K palette.

## 3. Libraries (read each doc before use)
1. **shadcn/ui** is the base system for all components and theme tokens.
   - Docs: https://ui.shadcn.com/docs
   - Tailwind v4: https://ui.shadcn.com/docs/tailwind-v4
   - Manual install (we use Bun with bun-plugin-tailwind, not Vite or Next): https://ui.shadcn.com/docs/installation/manual
   - Sidebar https://ui.shadcn.com/docs/components/sidebar , Data Table https://ui.shadcn.com/docs/components/data-table , Sheet https://ui.shadcn.com/docs/components/sheet , Command https://ui.shadcn.com/docs/components/command , plus Dialog, Tabs, Badge, Tooltip, Skeleton, Sonner.
   - Layout reference: https://ui.shadcn.com/blocks
   - New components go in `packages/ui`. Use the shadcn CLI only if it works with our setup; otherwise copy the source.
2. **Charts:** shadcn Charts (Recharts) for every chart.
   - https://ui.shadcn.com/charts
   - https://ui.shadcn.com/docs/components/chart
   - https://recharts.org/en-US/api
   - Stacked bar and area charts, tooltips listing every series, colors from CSS variables.
3. **Tables:** TanStack Table. https://tanstack.com/table/latest
4. **Icons:** lucide-react only. https://lucide.dev/icons
5. **React Bits:** at most 2 small accents, only on Landing and empty states. Never on tables or charts. Copy the source in.
   - https://reactbits.dev
   - https://github.com/DavidHDev/react-bits
6. **HeroUI v3** (Tailwind v4 + React Aria): only where shadcn has no good equivalent, at most 3 components, listed in the commit body.
   - https://heroui.com/docs/react
   - https://heroui.com/docs/react/getting-started/theming
   - https://heroui.com/react/llms-patterns.txt
   - Packages `@heroui/react` and `@heroui/styles`. Not v2.
   - HeroUI and shadcn both define `--background`, `--foreground`, `--accent`. Keep ONE theme file, map HeroUI variables to the shadcn values, and check nothing changes color. If they clash and can't be fixed cleanly, drop HeroUI and say why.

## 4. Rules for every page
- Money arrives as integer micros. Format as a string. No float math on money.
- Loading skeleton, empty state and error state on every page.
- Works at 1280px and is usable on mobile (sidebar becomes a sheet).
- Visible keyboard focus. Status never shown by color alone.
- Data from TanStack Query and the Eden client. No hardcoded data in pages; only `seed:demo` makes fake data.
- If an endpoint is missing (for example `GET /usage/summary`, `GET /usage/breakdown`, the logs list and detail), add it in the existing module with no schema change.
- Do not build Runs, Guard or Replay pages yet.

## 5. Done means
- Screenshots in dark and light in `docs/img/dashboard/`, or exact pages to open.
- `docs/MANUAL_TESTING.md` updated to match the new UI.
