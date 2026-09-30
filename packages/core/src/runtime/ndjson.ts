/**
 * Newline-delimited JSON — the wire format for `dino.turn()`'s stream.
 * Isomorphic: `readNdjson` runs client-side (`DinoProvider`, over a `fetch`
 * `Response`), `ndjsonStream` runs server-side (`dino.handlers.fetch()`,
 * turning an `AsyncIterable<TurnFrame>` into a `ReadableStream<Uint8Array>`).
 * Both sides use only `ReadableStream`/`TextDecoderStream`/`TextEncoder`,
 * standard Web APIs every browser this targets already implements and Node
 * 18+ provides globally — no new dependency, same reasoning
 * `feature/poc-implementation`'s `src/shell/ndjson.ts` used for why it built
 * its own small reader instead of pulling in a streaming-JSON library.
 */

/** Reads a newline-delimited JSON stream — one parsed value per line. */
export async function* readNdjson<T>(response: Response): AsyncGenerator<T> {
  if (!response.body) return;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      let newline: number;
      while ((newline = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (line.trim().length === 0) continue;
        yield JSON.parse(line) as T;
      }
    }
    if (buffer.trim().length > 0) {
      yield JSON.parse(buffer) as T;
    }
  } finally {
    reader.releaseLock();
  }
}

/** One NDJSON line for `value` — `JSON.stringify` plus a trailing newline. */
export function ndjsonLine(value: unknown): string {
  return JSON.stringify(value) + "\n";
}

/**
 * Turns an `AsyncIterable<T>` into a `ReadableStream<Uint8Array>` of NDJSON
 * lines — what `dino.handlers.fetch()` hands back as a `Response` body.
 * Never throws past the stream boundary: a generator that throws mid-stream
 * simply ends the stream (the caller's last frame already carries whatever
 * typed failure it needed to report — failures are values, never a thrown
 * exception the transport has to smuggle out-of-band).
 */
export function ndjsonStream<T>(source: AsyncIterable<T>): ReadableStream<Uint8Array> {
  const iterator = source[Symbol.asyncIterator]();
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await iterator.next();
      if (done) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(ndjsonLine(value)));
    },
    async cancel() {
      await iterator.return?.();
    },
  });
}
