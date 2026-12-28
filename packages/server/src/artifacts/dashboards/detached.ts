import type { DashboardBuildOptions } from "./types";

/**
 * Runs a build on its own and yields its messages. When `signal` fires or the reader stops, only
 * the reading ends: a closed tab doesn't stop the build. Without an id yet the build ends too,
 * since nobody could open or stop it.
 */
export async function* readDetached(
  build: (signal: AbortSignal) => AsyncIterable<string>,
  hasId: () => boolean,
  { signal, waitUntil }: DashboardBuildOptions = {},
): AsyncGenerator<string, void> {
  signal?.throwIfAborted();
  const stop = new AbortController();
  const messages: string[] = [];
  let ended = false;
  let wake = () => {};
  const task = (async () => {
    try {
      for await (const message of build(stop.signal)) {
        messages.push(message);
        wake();
      }
    } finally {
      ended = true;
      wake();
    }
  })();
  // A reader still here gets the error below; one that left has nobody to tell.
  const settled = task.catch(() => {});
  waitUntil?.(settled);

  const onAbort = () => wake();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    for (;;) {
      signal?.throwIfAborted();
      if (messages.length) yield messages.shift()!;
      else if (ended) return await task;
      else await new Promise<void>((resolve) => (wake = resolve));
    }
  } finally {
    signal?.removeEventListener("abort", onAbort);
    if (!ended && !hasId()) stop.abort(signal?.reason);
  }
}
