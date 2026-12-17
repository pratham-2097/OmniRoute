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
3. Open Providers and Catalog (after the UI work). Expected: you can add a provider key and see models; keys show only the last four characters.

## Current setup limits
The current GUI uses Dashboard and Usage, not the planned Activity/Logs redesign. Providers and Catalog pages are still pending. An existing bootstrap account keeps its existing password and does not get a new credentials file. Newly created accounts get the private file; no password-change screen exists yet. Do not reset an existing password just to create the file.
