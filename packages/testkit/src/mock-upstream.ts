export interface RecordedRequest {
  path: string;
  headers: Headers;
  body: Uint8Array;
}
export type MockReply =
  | Response
  | ((request: RecordedRequest) => Response | Promise<Response>);
export function mockUpstream(replies: MockReply[]) {
  const requests: RecordedRequest[] = [];
  const queue = [...replies];
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const recorded = {
        path: new URL(request.url).pathname,
        headers: new Headers(request.headers),
        body: new Uint8Array(await request.arrayBuffer()),
      };
      requests.push(recorded);
      const next = queue.shift();
      if (!next)
        return new Response("Mock response queue exhausted", { status: 500 });
      return typeof next === "function" ? next(recorded) : next;
    },
  });
  return { url: server.url.origin, requests, stop: () => server.stop(true) };
}
export function sseResponse(text: string, chunkSize = 7): Response {
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        if (offset === bytes.length) {
          controller.close();
          return;
        }
        controller.enqueue(bytes.slice(offset, offset + chunkSize));
        offset = Math.min(bytes.length, offset + chunkSize);
      },
    }),
    { headers: { "content-type": "text/event-stream" } },
  );
}
