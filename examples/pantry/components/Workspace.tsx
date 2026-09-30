"use client";

import { createDinoClient, createReactCatalog, DinoComposer, DinoProvider, DinoSurface } from "@dino/react";
import type { SurfaceState } from "@dino/core";
import { intents, type Intent } from "../dino.intents";
import { pantryTableSpec } from "./PantryTable";
import { answerSpec } from "./Answer";

const catalog = createReactCatalog([pantryTableSpec, answerSpec]);

// No coldStart in M1 (Docs/06-runtime-design.md milestone table) — a fixed,
// deterministic prompt takes its place.
const initialState: SurfaceState<Intent> = {
  id: "cold-start",
  mode: "FIND",
  root: "root",
  components: {
    root: {
      id: "root",
      type: "Answer",
      props: { blocks: [{ kind: "paragraph", inline: [{ text: "Ask about anything in the pantry — what you have, what's running low, or what to cook." }] }] },
    },
  },
  data: {},
  provenance: {},
  revision: 0,
};

// `I` is inferred from `intents`/`catalog` here too — never annotated.
const client = createDinoClient({ endpoint: "/api/dino", intents, catalog });

export function Workspace() {
  return (
    <DinoProvider client={client} initialState={initialState} catalog={catalog}>
      <main>
        <DinoSurface />
      </main>
      <DinoComposer />
    </DinoProvider>
  );
}
