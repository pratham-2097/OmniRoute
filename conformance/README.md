# Protocol conformance

Run bun run conformance with DATABASE_URL_TEST pointing to a dedicated disposable test database, DATABASE_URL pointing elsewhere, REDIS_URL and the normal gateway env. The runner resets only the guarded test database between fixtures. Do not run it concurrently with other suites on that database.

Use -- --client claude-code to filter fixtures. Each JSON fixture follows fixture.schema.json. Pending cases are reported as skipped. Initial cases are hand-built, not real-session recordings.

The dev-only CONFORMANCE_RECORD_DIR flag writes private fixtures from actual upstream traffic. It is off by default and refuses production. Auth/cookie/key headers and known key patterns are removed. Review recordings manually for personal data and additional secrets before committing them. PII scanning arrives with Agent Guard.

Recordings contain request and upstream bytes as base64. Native passthrough fixtures assert exact body and response-byte equality. Translated recordings require golden translated expectations before inclusion in the passthrough runner.

The CI conformance job runs the reusable .github/actions/conformance action with isolated Postgres/Redis services. Callers must check out the repository, provision DATABASE_URL_TEST, and supply the normal test environment. The action resets the test database between fixtures and requires at least 20 passing cases.

An optional expect.bodyBase64 records the client-visible golden output for translation or injected usage-event filtering. All other passthrough cases compare directly against upstream bytes.
