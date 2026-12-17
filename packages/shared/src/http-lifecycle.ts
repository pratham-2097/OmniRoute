import { log } from "./log";
const starts = new WeakMap<
  Request,
  { id: string; at: number; logged?: boolean }
>();
export function startRequest(request: Request) {
  const value = { id: crypto.randomUUID(), at: Date.now() };
  starts.set(request, value);
  return value.id;
}
export function accessLog(request: Request, status: number, route: string) {
  const value = starts.get(request);
  if (!value || value.logged) return;
  value.logged = true;
  log("info", "HTTP request", {
    request_id: value.id,
    method: request.method,
    path: route,
    status,
    latency_ms: Date.now() - value.at,
  });
}
export async function oversized(
  request: Request,
  maximum: number,
): Promise<boolean> {
  if (Number(request.headers.get("content-length")) > maximum) return true;
  if (!request.body) return false;
  const reader = request.clone().body!.getReader();
  let size = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) return false;
      size += next.value.byteLength;
      if (size > maximum) {
        void reader.cancel().catch(() => {});
        return true;
      }
    }
  } finally {
    reader.releaseLock();
  }
}
const background = new Set<Promise<unknown>>();
export function trackBackground<T>(task: Promise<T>): Promise<T> {
  background.add(task);
  void task.finally(() => background.delete(task)).catch(() => {});
  return task;
}
export async function drainServer(
  server: { stop(force?: boolean): Promise<void> },
  close: () => Promise<void>,
  milliseconds = 30000,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      (async () => {
        await server.stop(false);
        while (background.size) await Promise.allSettled([...background]);
      })(),
      new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          void server.stop(true).finally(resolve);
        }, milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    await close();
  }
}
