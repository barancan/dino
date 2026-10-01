/**
 * Fake HTTP transports for the classifier and the composer, lifted from the pattern
 * `examples/pantry/dino.turn.integration.test.ts` established: drive the REAL
 * `@typesafe-ai/sdk` and `@anthropic-ai/sdk` clients (through `createDino`'s own
 * `models.classifier.fetch` / `models.composer.fetch` seam) over a canned `fetch`,
 * never a hand-rolled mock of either SDK's interface.
 *
 * `@dino/eval` has no key, no network, and will not have one for M5 (the milestone
 * brief: "there is no Anthropic key and there will not be one for M5") — every test in
 * this package, and every exported helper that builds a `Dino`, runs over one of these.
 * The ONE exception in the whole repo is `examples/pantry`'s live eval, which is gated
 * exactly like `classify.live.test.ts` and calls `dino.resolve()` directly against real
 * Jev — it never touches the composer, so it never needs `createFakeAnthropicFetch`.
 */

function sseFrame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** One canned Anthropic `tool_use` turn, as SSE — `content_block_start` /
 *  `input_json_delta` / `content_block_stop` per block, then `message_delta`
 *  (`stop_reason: "tool_use"`) and `message_stop`. */
export function anthropicToolUseResponse(blocks: Array<{ id: string; name: string; input: unknown }>): Response {
  const lines: string[] = [];
  lines.push(
    sseFrame("message_start", {
      type: "message_start",
      message: {
        id: "msg_fake",
        type: "message",
        role: "assistant",
        content: [],
        model: "claude-opus-5",
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 0 },
      },
    }),
  );
  blocks.forEach((block, index) => {
    lines.push(
      sseFrame("content_block_start", {
        type: "content_block_start",
        index,
        content_block: { type: "tool_use", id: block.id, name: block.name, input: {} },
      }),
    );
    lines.push(
      sseFrame("content_block_delta", {
        type: "content_block_delta",
        index,
        delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input) },
      }),
    );
    lines.push(sseFrame("content_block_stop", { type: "content_block_stop", index }));
  });
  lines.push(sseFrame("message_delta", { type: "message_delta", delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 20 } }));
  lines.push(sseFrame("message_stop", { type: "message_stop" }));
  return new Response(lines.join(""), { status: 200, headers: { "content-type": "text/event-stream" } });
}

/** Returns canned SSE responses from a queue, in order — one per
 *  `messages.stream()` call the composer loop makes. */
export function createFakeAnthropicFetch(responses: Response[]): typeof fetch {
  let i = 0;
  return (async () => {
    if (i >= responses.length) throw new Error("fake anthropic transport: no more canned responses");
    return responses[i++];
  }) as typeof fetch;
}

/** Canned `systemOne` JSON responses, one per resolver call. */
export function createFakeTypesafeFetch(answers: Array<Record<string, unknown>>): typeof fetch {
  let i = 0;
  return (async () => {
    if (i >= answers.length) throw new Error("fake classifier transport: no more canned responses");
    const answer = answers[i++];
    return Response.json({ model: "jev-1.13.0", answers: answer, usage: { input_tokens: 5, output_tokens: 5 } });
  }) as typeof fetch;
}

/** Always 429 — real `TypeSafeClient` maps this to a `RateLimitError`,
 *  `mapErrorToFailure` to `IntentFailure.reason === "rate_limited"`. */
export function createRateLimitedFetch(): typeof fetch {
  return (async () => new Response(JSON.stringify({ error: { message: "rate limited" } }), { status: 429, headers: { "content-type": "application/json" } })) as typeof fetch;
}

/** Never resolves on its own — only rejects when the caller's `AbortSignal` fires.
 *  Paired with a short `timeoutMs` on `resolveIntent`, this makes the REAL SDK's own
 *  timeout machinery (`TypeSafeClient.attempt`'s `setTimeout` + `AbortController`)
 *  produce a genuine `APITimeoutError`, not a simulated one. */
export function createHangingFetch(): typeof fetch {
  return ((_url: unknown, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("The operation was aborted.", "AbortError")));
    })) as typeof fetch;
}

/** A 2xx response whose body doesn't hold together against our own contracts
 *  (`parseIntentAnswers`) — an out-of-enum `choice`, a `confidence` outside
 *  `[0, 1]`. Real SDK parse succeeds; OUR validation throws `ResponseValidationError`,
 *  mapped to `IntentFailure.reason === "invalid_response"`. */
export function createMalformedFetch(): typeof fetch {
  return (async () =>
    Response.json({
      model: "jev-1.13.0",
      answers: {
        mode: { choice: "NOT_A_REAL_INTENT", probabilities: { NOT_A_REAL_INTENT: 1.4 }, confidence: 1.4 },
        rung: { choice: "text", probabilities: { text: 1 }, confidence: 1 },
        continuity: { choice: "extend", probabilities: { extend: 1 }, confidence: 1 },
        scope: { choice: "none", probabilities: { none: 1 }, confidence: 1 },
      },
    })) as typeof fetch;
}
