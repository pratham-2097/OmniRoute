export interface SSEEvent {
  data: string;
  event?: string;
  id?: string;
  raw: string;
}
export class SSEParser {
  private decoder = new TextDecoder();
  private buffer = "";
  private raw = "";
  private data: string[] = [];
  private event: string | undefined;
  private id: string | undefined;
  push(chunk: Uint8Array, final = false): SSEEvent[] {
    this.buffer += this.decoder.decode(chunk, { stream: !final });
    const events: SSEEvent[] = [];
    for (;;) {
      const match = /\r\n|\r|\n/.exec(this.buffer);
      if (
        !match ||
        (!final && match[0] === "\r" && match.index === this.buffer.length - 1)
      )
        break;
      const line = this.buffer.slice(0, match.index);
      this.buffer = this.buffer.slice(match.index + match[0].length);
      this.line(line, match[0], events);
    }
    if (final) {
      if (this.buffer) {
        this.line(this.buffer, "", events);
        this.buffer = "";
      }
      if (this.raw) this.emit(events);
    }
    return events;
  }
  private line(line: string, ending: string, events: SSEEvent[]) {
    this.raw += line + ending;
    if (line === "") {
      this.emit(events);
      return;
    }
    if (line.startsWith(":")) return;
    const colon = line.indexOf(":");
    const name = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (name === "data") this.data.push(value);
    else if (name === "event") this.event = value;
    else if (name === "id" && !value.includes("\0")) this.id = value;
  }
  private emit(events: SSEEvent[]) {
    events.push({
      data: this.data.join("\n"),
      raw: this.raw,
      ...(this.event ? { event: this.event } : {}),
      ...(this.id !== undefined ? { id: this.id } : {}),
    });
    this.raw = "";
    this.data = [];
    this.event = undefined;
  }
}
export async function* readSSE(
  stream: ReadableStream<Uint8Array>,
): AsyncGenerator<SSEEvent> {
  const reader = stream.getReader();
  const parser = new SSEParser();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      yield* parser.push(value);
    }
    yield* parser.push(new Uint8Array(), true);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
