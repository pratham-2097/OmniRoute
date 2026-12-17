# Provider presets

Bring your own keys. Free keys are never pooled, shared across users or resold.
Presets start disabled. Adding an encrypted credential enables a verified provider.
Free eligibility depends on the account behind the key. Confirm that account's free plan before importing it.
Limits are descriptive metadata; real upstream quota responses drive routing.

Sources and verification dates live in packages/db/prisma/provider-presets.json.
Groq's OpenAI-compatible endpoint and openai/gpt-oss-120b are confirmed by its official model and rate-limit docs.
OpenRouter's documented :free variant is zero cost; availability varies.
Gemini, Mistral and Cerebras entries marked [unverified] stay disabled pending current account/model verification.
GitHub Models retired July 30, 2026. It stays disabled and has no active token configuration.
See https://docs.github.com/en/github-models.

Import configured preset keys with bun run scripts/providers-import-env.ts after seeding.
The importer never prints key values. Paid prices remain owner-maintained in pricing.json.

Send x-omniroute-prefer: free to order free mappings before paid mappings. Free 429 responses suppress the credential until Retry-After or next UTC midnight. Routing ignores the skip list when Redis is unavailable. Paid fallback uses catalog pricing.

## Local models

The Ollama preset uses http://localhost:11434/v1 without an Authorization header. An admin refreshes installed models with POST /admin/providers/:id/refresh-models. Unknown tool capability stays false. In Docker set the preset URL to http://host.docker.internal:11434/v1. Private endpoints require the seeded local preset; metadata endpoints remain rejected. A real local qwen3:4b-instruct chat passed through the gateway during M2-10 acceptance.
