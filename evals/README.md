# dino eval harness (Agent H)

Measures the claim `Docs/00-concept.md` makes: dino gets you to an action
faster than doing the same task by hand in Linear, without the interface
collapsing the way EvoGenUI-Bench's 74.9%→37.3% turn-to-episode drop shows
generative UI usually does (`Docs/02-research.md` §1). See
`Docs/04-implementation-spec.md`, "Agent H · Eval harness" for the full spec
this package implements.

## Running it

```bash
npx vitest run evals/                        # everything, including the report
npx vitest run evals/report.eval.test.ts     # just the report ("npm run eval" today — see below)
npx tsc --noEmit                              # typecheck
```

Writes `evals/reports/latest.json` and `evals/reports/latest.md` (gitignored
— regenerated every run).

**Why not `npm run eval`?** This package's brief is scoped to `evals/**` —
"write nothing outside it" — and wiring an npm script means a one-line
addition to the root `package.json`'s `"scripts"`, which is outside that
path. Add `"eval": "vitest run evals/report.eval.test.ts"` there to get the
real command; nothing in `evals/` needs to change when you do.

### Running against a real Jev

No live Typesafe key exists anywhere in this worktree today (`Docs/resolver.md`,
"CredentialStore — fixture pending Agent E" — this is true of the whole
system, not a gap specific to this package). Set `TYPESAFE_API_KEY` (and
optionally `TYPESAFE_MODEL`, pinned, never `jev-latest`) before running the
eval to get a real confidence-vs-accuracy curve and real resolution latency
instead of the honest `not_configured` results you'll see by default. See
`evals/lib/credential-sources.ts`.

## What's real vs. stubbed vs. blocked

Everything under `evals/lib/` calls the REAL, merged packages — `resolveIntent`
(unmocked), the real component catalog and its real `propsSchema`s, the real
`applyPatch`/`applyBatch` reducer, real `axe-core` runs. Nothing in this
harness reimplements what another agent's package already does.

Two things could not be made real in this worktree, and are clearly labeled
everywhere they appear (in code comments and in every report section's
`note` field):

1. **The composer (Agent F, `src/composer/**`) doesn't exist yet.**
   `evals/lib/stub-composer.ts` is a scripted stand-in that always reaches
   decision-ready, by construction — it cannot fail, because it was written
   knowing the answer. Numbers that flow through it (episode completion,
   turns-to-decision-ready) are **harness self-tests**, proving the
   turn-counting and aggregation math is correct and ready, not a claim
   about dino's real performance. Swapping F in is a one-function change —
   see the comment at the top of `stub-composer.ts`.
2. **No live Typesafe credential exists.** The confidence-vs-accuracy curve
   (spec item 1) and the resolution-latency stage (item 3) both need one.
   Run with `TYPESAFE_API_KEY` set to get real numbers instead of an honest
   `not_configured` result for every corpus item.

Three more wait on packages that don't exist in this worktree at all:

- **Turns-to-action** (the real headline, spec item 0) needs Agent K's
  approval gate. Measuring **turns-to-decision-ready** instead — turns until
  the surface holds everything needed to act — is the sequencing this
  package's brief calls for explicitly.
- **Cross-model comparison** (item 7) and **export fidelity** (item 9) need
  Agent F and Agent J respectively. `model-comparison.ts` plans against the
  real model allowlist but throws `NotImplementedError` rather than
  fabricate a row; `export-fidelity.test.ts` is `describe.skip`ped with the
  exact shape to fill in once J lands.
- **Interaction freeze under load** (item 10) needs Agent G's shell (the
  patch queue ADR 0006 describes). `interaction-freeze.test.ts` is likewise
  `describe.skip`ped.

**Hand-done Linear baselines** (`evals/corpus/baselines.ts`) are a documented
step-count-and-time protocol, not stopwatch data — no interactive Linear
session was available to this agent to actually run and time. This is the
biggest open gap in item 0; see that file's header for exactly what running
it for real requires.

## Layout

```
evals/
├── corpus/
│   ├── utterances.ts    labeled corpus (210 items) for the confidence curve
│   ├── tasks.ts          the PM task set (turns-to-decision-ready / episodes / breadth)
│   └── baselines.ts      hand-done Linear baseline protocol + estimates
├── lib/
│   ├── credential-sources.ts   how this package gets a CredentialStore
│   ├── resolver-harness.ts     runs the REAL resolveIntent over a corpus
│   ├── confidence-curve.ts     bucketing, threshold recommendation, confusion pairs
│   ├── catalog-validator.ts    a real PatchValidator built from the real catalog
│   ├── stub-composer.ts        STUB — see above
│   ├── episode-runner.ts       runs one task's turns through resolver + (stub) composer
│   ├── sample-props.ts         one valid props object per catalog type
│   ├── tiering.ts              T1/T2/T3 split
│   ├── grounding.ts            wraps the real unsourcedDataPaths/orphanedProvenancePaths
│   ├── degradation.ts          forces 429/timeout through the real resolver
│   ├── latency.ts              per-stage latency (2 of 4 stages measurable today)
│   ├── accessibility.ts        axe-core over every real catalog component
│   ├── model-comparison.ts     BLOCKED on F — plan only
│   └── report.ts               assembles everything above into the final report
├── screenreader-checklist.md   manual a11y checklist — not yet run, see the file
├── export-fidelity.test.ts     skipped — blocked on Agent J
├── interaction-freeze.test.ts  skipped — blocked on Agent G
└── report.eval.test.ts         "npm run eval" — generates + persists the report
```

## Adding a task

Add an entry to `PM_TASKS` in `evals/corpus/tasks.ts`:

- `turns`: the utterance for each turn (empty array for an ambient/cold-start
  task — see `monitor-cold-start` for the pattern).
- `goldModes`: one gold `Mode` per turn, same length as `turns`.
- `requiredComponentTypes`: the real catalog types (`catalog.list()` in
  `src/ui`) that must all be present for the surface to count as
  decision-ready for this task. The stub composer reveals one per turn, in
  order, so this list also doubles as the stub's script.
- `baseline`: the hand-done step list, turn count, and an estimated minutes
  figure — see `evals/corpus/baselines.ts` for the rubric ("what counts as
  one turn").

`evals/corpus/tasks.test.ts` will catch an unknown component type or a
`turns`/`goldModes` length mismatch immediately.

To extend the confidence-vs-accuracy corpus, add utterances to the relevant
function in `evals/corpus/utterances.ts` (or a new mode-specific function) —
`utterances.test.ts` enforces the 200-500 size window, unique ids, unique
text, and minimum-per-mode coverage.
