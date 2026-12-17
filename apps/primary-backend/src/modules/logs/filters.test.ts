import { expect, test } from "bun:test";
import { filters } from "./service";
test("log filters retain caller scope and combine free/provider filters", () => {
  expect(filters(7, {})).toEqual({ userId: 7 });
  expect(
    filters(8, {
      model: "fixture",
      provider: "mock",
      free: true,
      status: "OK",
    }),
  ).toEqual({
    userId: 8,
    requestedModel: { contains: "fixture" },
    status: "OK",
    modelProviderMapping: { provider: { slug: "mock" }, isFree: true },
  });
});
