# Manual testing guide

Always use `localhost`, not `127.0.0.1`. Checks 1 to 5 need no provider keys or credits. Checks 6 to 8 need the dev bootstrap (see check 6).

If anything fails, note the step, the visible error and the HTTP status. Do not include passwords, cookies or API key values.

## 1. Create your account
1. Open Signup.
2. Enter an email you can remember and a password of at least eight characters. Use a test password.
3. Click the create-account button.

Expected: account creation succeeds. Signup may redirect to Sign in or sign you in automatically (see the changelog in the latest commit). No email-verification step is implemented.

## 2. Check login
1. Open Sign in.
2. Enter your email with an incorrect password. Submit.
   Expected: an error appears, and you remain signed out.
3. Enter the correct password and submit. Wait briefly for the redirect.
   Expected: Dashboard opens.
4. Refresh the page.
   Expected: you stay signed in.

## 3. Check session security and logout
1. Open browser Developer Tools, Application/Storage, Cookies, localhost. Find the auth cookie.
   Expected: HttpOnly is enabled and SameSite is Lax. Secure is intentionally disabled for local HTTP.
2. Click Sign out in the sidebar. Manually open Dashboard.
   Expected: you are redirected to Sign in.
3. Sign back in.

## 4. Check API key management
1. Open API Keys. Enter a name such as Manual check. Create the key.
2. Copy the complete key into a temporary private note.
   Expected: the full key is shown once.
3. Refresh the page.
   Expected: the key remains listed, but its complete secret is no longer available.
4. Disable the key, refresh, then enable it again.
   Expected: its enabled/disabled state persists.
5. Enable Record encrypted bodies, change the recording TTL, click outside the TTL field, and refresh.
   Expected: both settings persist. Use only fake, nonsensitive prompts when recording; redaction is not implemented yet.

## 5. Check empty dashboard pages
1. Open Usage. Expected: "No requests yet" for a new account.
2. Open Credits. Expected: a new account normally has zero balance. Ordinary users cannot grant themselves credits.
3. Return to Dashboard. Expected: zero spend. The provider-health card may say it is unavailable to ordinary users; it requires an admin account.

## 6. Prepare for request testing (dev bootstrap)
Run once for your account (replace the email; never put passwords or provider secrets in commands):

    bun run --cwd packages/db dev:bootstrap -- you@example.com

It promotes the account to admin, grants test credits, and configures a local mock provider and model (`mock/echo`). It refuses to run against a production database. Start the mock with `bun run --cwd packages/testkit mock:dev` (localhost:4010), then refresh the dashboard. New accounts have a generated password in the gitignored `.dev-admin-credentials.txt`; existing account passwords are unchanged. Bootstrap grants $5 once through the ledger. Both commands need the local env, including DATABASE_URL and OMNIROUTE_MASTER_KEY.

## 7. Test a request
In Postman, Insomnia or another GUI HTTP client:
1. POST `http://localhost:4000/v1/chat/completions`
2. Headers: `Authorization: Bearer YOUR_OMNIROUTE_KEY`, `Content-Type: application/json`
3. Raw JSON body:

       {"model": "mock/echo", "messages": [{"role": "user", "content": "Say hello"}], "max_tokens": 32}

4. Send.
   Expected: HTTP 200, an assistant response, and response headers containing `x-omniroute-request-id` and `x-omniroute-cost-micros`.
5. Refresh Usage.
   Expected: a row showing model, tokens, cost and status. The development mock reports 10 input / 5 output tokens and fixture prices charge 1 micro-dollar per call. Details show a transcript only if recording was enabled before the request.
6. Repeat with `"stream": true`.
   Expected: SSE output; usage and the charge appear after completion.

## 8. Check disabled and deleted keys
1. Disable the working key in the dashboard and repeat the request. Expected: HTTP 401 immediately.
2. Enable it again and repeat. Expected: HTTP 200.
3. Delete the key and repeat. Expected: HTTP 401. Refresh Usage: earlier request history must remain.

## 9. Admin checks (after the bootstrap)
1. Open Dashboard as the admin account. Expected: the provider-health card shows provider and breaker states.
2. Open Credits. Expected: the grant form is visible for admins only.
3. Open Providers and Catalog. Expected: you can add a provider key and see models; keys show only the last four characters.

## Current setup limits
The original Dashboard and Usage UI remains in use. Providers, Catalog, Logs and Settings use the existing component style. The Activity redesign is deferred. An existing bootstrap account keeps its existing password and does not get a new credentials file. Newly created accounts get the private file; no password-change screen exists yet. Do not reset an existing password just to create the file.


## 10. Providers and catalog
1. As an admin, open /providers. Add a key using the dialog.
   Expected: only the last four characters appear after saving. Never share the key or screenshots of the entry field.
2. Disable and re-enable the provider.
   Expected: the state persists after refresh.
3. Open /admin/catalog. Select a model, provider or mapping to edit its record JSON. Prices use dollar strings per million tokens.
   Expected: saving a valid record updates the catalog. Referenced history prevents destructive mapping deletion.
4. Unverified provider presets stay disabled. GitHub Models is retired and unavailable.

## 11. Local inference and free preference
1. Start Ollama with an installed model. Set the seeded Ollama provider base URL to your local endpoint in Catalog.
2. Send POST /admin/providers/PROVIDER_ID/refresh-models in a GUI HTTP client using your admin auth cookie.
   Expected: installed models appear in the catalog. In Docker use host.docker.internal instead of localhost.
3. Send the chat from section 7 using ollama/YOUR_INSTALLED_MODEL.
   Expected: HTTP 200, a recorded request, zero cost and no provider key requirement.
4. For an eligible free hosted mapping, add x-omniroute-prefer: free in the GUI client.
   Expected: healthy free mappings precede paid mappings. Paid fallback uses its configured price.

## 12. Logs
1. Open /logs after the mock JSON and SSE calls from section 7.
   Expected: request rows and page-volume histogram.
2. Set model, provider, status or free/paid filters. Copy the URL into a new tab.
   Expected: filters persist and show only your matching rows.
3. Open Details.
   Expected: tokens, cost, latency, available gateway headers and attempt details. Older rows explicitly show missing attempt metadata. Recordings appear only when opted in and still within TTL.
4. Open Attempts and Sessions.
   Expected: recorded upstream attempts and per-key summaries for the current page.

## 13. Export and delete
1. Open /settings and download the export.
   Expected: only your conversations and ledger, with active opt-in recordings. No provider or API key secrets.
2. Test deletion only on a disposable account. Enter an incorrect password.
   Expected: refusal. Correct password plus confirmation permanently removes that account and its rows.
3. Sign in again with the deleted account.
   Expected: login fails.

## 14. Error reference
1. Send a gateway call without a key, or with an unknown model using a valid key.
   Expected: a documented gateway error with an omniroute.docs reference to docs/errors.md.
