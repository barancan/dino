/**
 * Reads `/api/compose`'s newline-delimited `ComposeFrame` stream. `ai`'s
 * `useChat` (ADR 0001's intended transport) is not installed in this
 * worktree — see the composer README for why this package built its own
 * small NDJSON reader against plain `fetch` instead of stubbing streaming
 * out entirely. Every browser this app targets already implements
 * `ReadableStream` + `TextDecoderStream`, so this needed no new dependency.
 */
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
