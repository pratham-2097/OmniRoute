# pi through OmniRoute

Set OMNIROUTE_API_KEY privately to an OmniRoute gateway key. Configure an enabled model with provider credentials and sufficient gateway credits.

For the existing OpenAI model mapping, add this provider to your pi models.json:

```json
{
  "providers": {
    "omniroute": {
      "baseUrl": "http://localhost:4000/v1",
      "api": "openai-completions",
      "apiKey": "$OMNIROUTE_API_KEY",
      "models": [{ "id": "openai/gpt-5-nano" }]
    }
  }
}
```

For native Anthropic calls, create another provider with api set to anthropic-messages, baseUrl set to http://localhost:4000, and the model ID set to an enabled Anthropic upstream model ID. Use the same gateway key environment reference. Provider secrets stay in the dashboard.

The models.json environment interpolation and provider fields are verified against pi's official documentation and source:
https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/models.md
https://github.com/badlogic/pi-mono/blob/main/packages/ai/src/types.ts

Run bun run conformance -- --client pi against a disposable test database. The hand-built fixtures prove both chat formats with mock upstreams. Live pi session verification belongs to M3-11.
