import { NextResponse } from "next/server";
import { z } from "zod";
import { inputEventSchema } from "@/contracts/intent";
import { modeSchema, surfaceStateSchema } from "@/contracts/surface";
import { resolveIntent } from "@/resolver";
import { credentialStore } from "@/connections";

/**
 * `POST /api/resolve` — the only path to Jev (ADR 0002). Server-side only:
 * this route holds the one place the Typesafe key is read.
 *
 * `IntentFailure` is a value, not an exception (ADR 0002), and that principle
 * is carried through to the HTTP layer on purpose: every well-formed request
 * gets a 200 with a `ResolveOutcome` body, whether that outcome succeeded or
 * failed. A 429 from Jev does not become a 5xx from us — collapsing it into
 * an HTTP error would force every caller to duplicate the `isIntentFailure`
 * narrowing contracts/intent.ts already provides, and would make "the model
 * failed" indistinguishable from "our own route is broken". Only a genuinely
 * malformed REQUEST (this route's own input, not Jev's output) gets 400.
 *
 * The CredentialStore here is Agent E's real, file-backed store
 * (`src/connections/store.ts`) — wired in by agent F/G while building the
 * MONITOR vertical slice (ADR 0008). Previously this imported the resolver's
 * own fixture, which meant a key saved through `/api/connections` was never
 * visible here: two separate in-memory stores, permanently disagreeing. That
 * is exactly the "semantic gap invisible to a type audit" ADR 0008 predicts —
 * every type lined up, but the wiring was wrong. With no key configured this
 * still returns `IntentFailure{reason:"not_configured"}`, honestly, but it
 * now becomes `configured` the moment the user saves a Typesafe key in
 * Settings, which the fixture could never do.
 */

const requestSchema = z.object({
  event: inputEventSchema,
  /** Null on cold start — see ComposeInput.state in src/contracts/provider.ts
   *  for the same convention on the composer side. */
  state: surfaceStateSchema.nullable(),
  /** Labels only, most-recent-last. buildProjection caps this to the last 3
   *  regardless of what's sent — the wire schema doesn't need to duplicate
   *  that cap. */
  recentIntents: z.array(modeSchema).default([]),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "request body must be JSON" }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid request", issues: parsed.error.issues }, { status: 400 });
  }

  const { event, state, recentIntents } = parsed.data;
  const outcome = await resolveIntent(event, state, recentIntents, { credentialStore });
  return NextResponse.json(outcome, { status: 200 });
}
