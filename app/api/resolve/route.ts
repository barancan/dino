import { NextResponse } from "next/server";
import { z } from "zod";
import { inputEventSchema } from "@/contracts/intent";
import { modeSchema, surfaceStateSchema } from "@/contracts/surface";
import { createFixtureCredentialStore, resolveIntent } from "@/resolver";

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
 * The CredentialStore here is the fixture in src/resolver/credential-store.fixture.ts,
 * standing in for Agent E's real persisted store, which doesn't exist in this
 * worktree yet. It starts fully unconfigured — no live Typesafe key exists —
 * so today every call correctly returns IntentFailure{reason:"not_configured"}.
 * Swapping in the real store later is a one-line change to this import.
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

// One store per server process. A fixture today; swapped for Agent E's real
// CredentialStore without touching resolveIntent or its callers.
const credentialStore = createFixtureCredentialStore();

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
