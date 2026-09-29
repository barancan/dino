/**
 * Minimal Server-Sent-Events line parser over a `ReadableStream<Uint8Array>`.
 * `ai`/`@ai-sdk/*` are not installed in this worktree (see `README.md`, "Why
 * no `ai` SDK") so the Anthropic Messages API's `stream: true` response is
 * consumed directly against `fetch`, which every runtime this app targets
 * (Node 22, the Next.js route handler runtime) already provides — no new
 * dependency needed for this alone.
 */
export interface SseEvent {
  event: string;
  data: string;
}

export async function* parseSse(stream: ReadableStream<Uint8Array>): AsyncGenerator<SseEvent> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      // SSE frames are separated by a blank line; each frame is one or more
      // "field: value" lines. Anthropic's stream sends one `event:` and one
      // `data:` line per frame.
      let sep: number;
      while ((sep = buffer.indexOf("\n\n")) !== -1) {
        const frame = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        yield parseFrame(frame);
      }
    }
    if (buffer.trim().length > 0) {
      yield parseFrame(buffer);
    }
  } finally {
    reader.releaseLock();
  }
}

function parseFrame(frame: string): SseEvent {
  let event = "message";
  const dataLines: string[] = [];
  for (const rawLine of frame.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    if (line.startsWith("event:")) {
      event = line.slice("event:".length).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice("data:".length).trimStart());
    }
  }
  return { event, data: dataLines.join("\n") };
}
