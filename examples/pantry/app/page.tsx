import { Workspace } from "@/components/Workspace";
import { dino } from "@/dino.config";
import type { Intent } from "@/dino.intents";
import type { SurfaceState } from "@dino/core";

/** Fallback only for a `coldStart` that (legitimately, per its own
 *  contract) returns `null` — e.g. no expiring items found. `dino.config.ts`'s
 *  `pantryColdStart` returns a real `RESTOCK` surface whenever the
 *  `expiring_items` tool is present, so this path is defensive, not the
 *  common case. */
function fallbackState(): SurfaceState<Intent> {
  return {
    id: "cold-start-fallback",
    mode: "FIND",
    root: "root",
    components: {
      root: { id: "root", type: "Root", props: {}, children: ["intro"] },
      intro: {
        id: "intro",
        type: "Answer",
        props: { blocks: [{ kind: "paragraph", inline: [{ text: "Ask about anything in the pantry — what you have, what's running low, or what to cook." }] }] },
        slot: "main",
      },
    },
    data: {},
    provenance: {},
    revision: 0,
  };
}

export default async function Page() {
  // Server component: calls `dino.coldStart()` directly — deterministic, no
  // model/classifier call, no extra network hop for the very first paint.
  const initialState = (await dino.coldStart()) ?? fallbackState();
  return <Workspace initialState={initialState} />;
}
