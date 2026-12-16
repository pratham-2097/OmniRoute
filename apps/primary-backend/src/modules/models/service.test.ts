import { expect, test } from "bun:test";
import { ModelsService } from "./service";

test("catalog mapping converts database IDs and preserves catalog fields", () => {
  expect(
    ModelsService.mapModel({
      id: 12,
      name: "Fixture",
      slug: "fixture/model",
      company: {
        id: 3,
        name: "Fixture Company",
        website: "https://example.com",
      },
    }),
  ).toEqual({
    id: "12",
    name: "Fixture",
    slug: "fixture/model",
    company: {
      id: "3",
      name: "Fixture Company",
      website: "https://example.com",
    },
  });
});
