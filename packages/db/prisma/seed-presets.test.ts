import { expect, test } from "bun:test";
import presets from "./provider-presets.json";
test("every preset carries source provenance and retired GitHub has no active configuration", () => {
  for (const preset of presets) {
    expect(new URL(preset.freeTier.sourceUrl).protocol).toBe("https:");
    expect(preset.freeTier.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  }
  const retired = presets.find((p) => p.slug === "github-models")!;
  expect(retired.envKey).toBeNull();
  expect(retired.baseUrl).toBeNull();
  expect(retired.models).toEqual([]);
});
