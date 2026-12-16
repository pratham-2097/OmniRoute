import { expect, test } from "bun:test";
import { SSEParser } from "./sse";
const fixture =
  ': keepalive\r\n\r\nevent: message\r\nid: abc\r\ndata: {"text":"café 😀"}\r\ndata: second line\r\n\r\ndata: [DONE]\n\n';
test("SSE parser preserves raw bytes and parses multiline data, comments and IDs", () => {
  const parser = new SSEParser();
  const frames = parser.push(new TextEncoder().encode(fixture), true);
  expect(frames.map((frame) => frame.raw).join("")).toBe(fixture);
  expect(frames[1]).toMatchObject({
    event: "message",
    id: "abc",
    data: '{"text":"café 😀"}\nsecond line',
  });
  expect(frames[2]?.data).toBe("[DONE]");
});
test("500 deterministic random byte-split schedules produce identical SSE events", () => {
  const bytes = new TextEncoder().encode(fixture);
  const expected = new SSEParser().push(bytes, true);
  for (let seed = 1; seed <= 500; seed++) {
    let state = seed;
    const parser = new SSEParser();
    const frames = [];
    let offset = 0;
    while (offset < bytes.length) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const size = 1 + (state % 19);
      frames.push(...parser.push(bytes.slice(offset, offset + size)));
      offset += size;
    }
    frames.push(...parser.push(new Uint8Array(), true));
    expect(frames).toEqual(expected);
  }
});
test("SSE accepts LF, CR and a final unterminated event", () => {
  const frames = new SSEParser().push(
    new TextEncoder().encode("data: a\r\rdata: b\n\ndata: c"),
    true,
  );
  expect(frames.map((frame) => frame.data)).toEqual(["a", "b", "c"]);
});
