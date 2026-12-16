import { expect, test, spyOn } from "bun:test";
import { log } from "./log";
test("structured logs include only allowed metadata", () => {
  const write = spyOn(process.stdout, "write").mockReturnValue(true);
  try {
    log(
      "error",
      "fixture event",
      Object.assign({ request_id: "fixture-id" }, { body: "fixture-secret" }),
    );
    const line = String(write.mock.calls[0]?.[0]);
    expect(line).not.toContain("fixture-secret");
    expect(JSON.parse(line).request_id).toBe("fixture-id");
    expect(JSON.parse(line).level).toBe("error");
  } finally {
    write.mockRestore();
  }
});
