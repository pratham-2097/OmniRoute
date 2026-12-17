# OmniRoute dashboard design brief

Main inspiration: OpenRouter's dashboard (activity charts, logs with a detail sheet, model browser, keys, credits, settings). Second inspiration: `docs/design/preview-reference.html` (our dark preview: tabs, Runs, Model Ladder, Agent Guard, Replay look). Keep the feel minimal, dark first, premium. Not a template look. Not cluttered.

`preview-reference.html` is a hardcoded mock for LOOK AND FEEL ONLY. Do not copy its fake numbers into the app. Every number in the real UI comes from the API or shows an empty state.

## Stack and libraries
- Keep: Bun, React 19, Tailwind v4 (bun-plugin-tailwind), react-router 7, TanStack Query, Eden, lucide-react.
- Components: shadcn/ui (copy-in components in `src/components/ui`). Add what is needed: sidebar, tabs, table, sheet, dialog, dropdown-menu, badge, tooltip, skeleton, sonner (toasts), command (search), popover, calendar/date range, switch, progress.
- Charts: shadcn `chart` (Recharts). Stacked bars, lines, area, simple histogram. No other chart library.
- React Bits: only for small accents (count-up numbers, subtle background or hero effect on Landing). Max 2 components, copy-in, no heavy animation on data pages. Respect prefers-reduced-motion.
- HeroUI: do not add. Two design systems in one app looks inconsistent. shadcn covers every need here.
- No new dependency without one line of justification in the commit body.

## Visual system
- Dark default, light theme supported via CSS variables. Neutral zinc/slate base, one accent colour (indigo or emerald, pick one and use it for primary actions and the main series), semantic colours only for status (green ok, amber warn, red error/killed).
- Typography: Inter (or Geist) for UI, a mono font for IDs, keys, model slugs and numbers in tables. Tabular numerals for money and counts.
- Spacing: 4px grid, cards with 1px borders and subtle radius, no heavy shadows, no gradients except one subtle accent on Landing.
- Density: compact tables (OpenRouter style), generous page padding. Skeleton loaders, never layout jumps. Every list and chart has an empty state with one action.
- Money is shown as dollars from micros (string math, never float arithmetic). Show up to 4 decimals for small amounts.
- Keyboard: `/` or Cmd+K opens a command palette (jump to page, search models, create key).
- URL holds filters (date range, model, provider, status) so views are shareable.

## Layout
- Left sidebar (collapsible): Activity, Logs, Models, Providers, Keys, Credits, Settings. Admin-only group: Catalog, Health. Bottom: balance chip, theme toggle, user menu.
- Top bar: page title, date-range picker where relevant, command palette trigger.
- Reserve sidebar slots (hidden until built): Runs, Guard, Replay.

## Pages (build in this order)
1. **Shell + theme**: sidebar, top bar, theme tokens, toasts, command palette, route guards (RequireAuth stays).
2. **Activity** (home, OpenRouter-style):
   - Range toggle (24h, 7d, 30d, custom). KPI row: spend, requests, tokens, avg latency, error rate, each with change vs previous period.
   - Chart 1: spend over time, stacked by model (top 8 + "other"), with legend toggles and hover tooltip listing each series.
   - Chart 2: tokens over time (input vs output vs cached stacked).
   - Chart 3: requests over time, split by status.
   - Breakdown tables: top models, top providers, top keys, each with spend, tokens, requests.
   - OmniRoute extras: "Saved by free models and fallback" card (only when real data exists), provider health strip (from `/health/providers`, M2-02), readiness card (is a provider key added, is a price set, is there credit).
3. **Logs** (OpenRouter-style):
   - Tabs: Requests, Attempts (one row per upstream try with fallback reason), Sessions (grouped by key until runs exist).
   - Histogram of request volume above the table, filter bar (model, provider, key, status, free/paid, date), column picker, infinite or paged table.
   - Row opens a right-side Sheet: summary, tokens, cost in micros and dollars, latency, ttft, provider waterfall of attempts, response headers `x-omniroute-*`, and the recording (only if recording was on) with copy-as-JSON.
4. **Models** (OpenRouter-style browser): search, filters (provider, free, context length, supports tools), sort (price, context, name), cards or table toggle. Each row: slug, providers, input/output price per million tokens, context, free badge. Click opens a detail drawer with the provider mappings and priority order. Use only catalog data.
5. **Providers**: list with status (enabled, healthy, breaker state), add-key dialog (key shown never after saving, last 4 only), test-connection button if the API supports it, enable/disable toggle.
6. **Keys**: table (name, prefix, created, last used, spend, RPM limit, status), create dialog with "copy once" reveal, edit limits, disable and delete (soft).
7. **Credits**: balance, ledger table with filters, grant form for admins only.
8. **Settings**: profile, sign out, theme, recording defaults and TTL, danger zone (placeholders only when the backend does not exist yet, clearly marked "coming soon").
9. **Landing + Signin + Signup**: restyle with the same system. One hero, three feature blocks, one honest quickstart snippet (3-line base URL change). No fake logos, no fake testimonials, no claims that are not built.

## Data
- Prefer existing endpoints. Where charts need aggregates, add the smallest endpoints (for example `GET /usage/summary?from&to&bucket=hour|day`, `GET /usage/breakdown?by=model|provider|key`) in the existing usage module, with TypeBox schemas, integer micros as strings, and one test each.
- A dev-only script `bun run --cwd packages/db seed:demo` may create realistic demo requests for screenshots. It must refuse to run unless `NODE_ENV` is not production and the database name ends in `_dev` or `_demo`. Demo rows are clearly marked and never shown as real.

## Quality bar
- Responsive down to tablet; mobile just must not break.
- Accessible: focus rings, labels, contrast AA, charts have text summaries.
- Each page has loading, empty, and error states.
- Screenshots of every page (dark and light) saved to `docs/img/dashboard/` for the README.
