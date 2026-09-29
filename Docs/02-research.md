# dino — Research Basis

*Everything in this document was gathered while shaping the concept (September 2026).
It records what we found, what we concluded, and where the evidence came from — so the
decisions can be re-examined rather than re-litigated from memory.*

---

## 1. Generative UI: state of the art

The field consolidated in 2026 around three things.

### RSC-based generative UI lost

Vercel's `streamUI` / `ai/rsc` is explicitly experimental and **development is paused**;
the docs tell you to migrate. It was extracted out of the main `ai` package into
`@ai-sdk/rsc` in v5 — maintained, not developed.

The migration guide is unusually blunt about *why*, and these failures are inherent to
streaming React trees over server actions rather than incidental bugs:

- Stream abortion via server actions is not possible — you cannot cleanly cancel a
  generation
- **Components remount and flicker on completion**
- Multiple suspense boundaries cause crashes
- **Quadratic data transfer** with `createStreamableUI` — each update re-sends the tree
- Closed RSC streams cannot be updated afterwards

**The recommended pattern:** server runs `streamText` in a plain route handler; tool
calls arrive as **typed tool parts** on the message; the client iterates `message.parts`
and switches on `part.type` then `part.state`.

Tool part states — the key primitive for streaming partial UI:

| State | Meaning | Render |
|---|---|---|
| `input-streaming` | args still arriving | skeleton, optimistic header from partial args |
| `input-available` | tool invoked, executing | loading component with known props |
| `output-available` | result ready | the real component |
| `output-error` | failed | error affordance, `part.errorText` |

### "Apps in chat" got a real standard

**MCP Apps (SEP-1865, Final)** unified OpenAI's Apps SDK and Shopify/community MCP-UI
into one spec — server-declared `ui://` HTML resources, sandboxed iframe, JSON-RPC over
`postMessage`. Shipped in Claude and ChatGPT on 26 January 2026.

Design details worth knowing even though we are not shipping third-party UI yet:

- **Hosts prefetch the template before the tool runs.** The stated rationale for
  predeclaration is performance and *"separation of presentation (template) from data
  (tool results), facilitating caching."* This is the same template/data split we adopt
  in surface state.
- `_meta.ui.visibility: ["model" | "app"]` lets a widget have a rich API surface hidden
  from the agent's tool list — a genuinely useful primitive for keeping context small.
- Servers **SHOULD provide text-only fallback** for all UI-enabled tools. Our escalation
  ladder is the same instinct, arrived at independently.
- Sizing is negotiated (`ui/notifications/size-changed`, fixed vs flexible per axis)
  rather than measured. This is the spec's answer to layout instability.

**Relevance to us:** if third parties ever need to contribute UI to dino, this is the
format — we get sandbox, CSP, size negotiation, theming handshake and cross-host
portability for free. Not in scope for the POC.

### The three architectural patterns

**(a) Whitelisted component registry.** Model picks a tool and arguments; the component
is a pure function of `(toolName, toolOutput)`.

- *Pros:* design-system fidelity and accessibility free; zero code-execution risk;
  trivially testable; deterministic rendering; cheapest latency (no UI tokens generated).
- *Cons:* bounded vocabulary; catalog growth is linear developer work and **sublinear in
  model reliability** — bigger catalogs select worse and eat context.
- Used by roughly 90% of shipping chat products. LangGraph, Tambo, CopilotKit, Amazon
  Rufus.

**(b) Declarative UI JSON/DSL tree.** Model emits a component *tree* referencing a
client-held catalog.

Canonical implementation is **Google A2UI** (Apache-2.0, v0.9.1 stable, v1.0 RC).
Two design decisions we adopt directly:

- **Flat component list with ID references, not nested trees** — explicitly chosen
  because it is LLM-friendly: the model can emit and revise components incrementally
  without rewriting enclosing structure.
- **Separate data model layer**, components bind by path. `updateDataModel` changes
  values without restructuring the UI.

Renderers exist for React, Angular, Lit, Flutter, Jetpack Compose. Bindings for A2A,
AG-UI and MCP.

**(c) Model writes real code, sandboxed.** Gemini 3 Dynamic View, Claude Artifacts, v0,
Figma Make.

- *Evidence it can be good:* Google's human raters ranked generative UI second only to
  human expert-designed sites, *"with a substantial gap from all other output methods."*
- *Evidence it is expensive:* Google's own admission of *"a minute or more"*; independent
  production reports of **1–5 minutes and ~220k tokens per session** for full-page
  regeneration.

**Our position:** (a) + (b) hybrid as the default — registry primitives arranged via a
flat declarative surface — with (c) confined to Tier 3 component synthesis, restricted
to primitive imports, sandboxed and promoted on approval.

### Shopify's intent-bubbling

The single most transferable idea in the space. The component is developer-authored and
complex (variant dependencies, inventory, subscriptions, localized pricing — *"not
features agents could reliably generate themselves"*), but **it never mutates state
directly.** It bubbles intents that the agent mediates and the user approves.

This decouples *who renders* from *who decides*. We adopt it wholesale, and extend it to
library growth.

### Failure modes and mitigations

**The four-layer defense** (Very Good Ventures). Its framing premise is the important
part: **UI hallucinations render as trustworthy widgets that users act on**, unlike a
wrong sentence a user can dismiss.

| Layer | Failure | Mitigation |
|---|---|---|
| Structural | Malformed output the client cannot render | Per-component JSON Schema, dual validators, automatic retry with corrective feedback |
| Semantic | Valid component chosen wrongly | Three-tier prompt architecture split by lifetime, so unrelated instructions cannot contaminate selection |
| Data | Right component, fabricated values | Tools for anything requiring lookup; context injection for server-known facts |
| Safety | Jailbreaks producing harmful rendered content | Screen prompts *and* responses |

*"Each layer catches a hallucination that only it catches"* — which is why
"just use structured outputs" under-delivers.

**Latency**, in order of leverage: don't generate UI tokens at all (registry selection);
precompute and cache on data change; prefetch the template; stream into a reserved
shell; semantic caching (GenCache reports ≥35% token savings, up to 73% on structurally
similar pairs); budget per stage rather than globally.

**Accessibility** is the weakest area and the strongest argument for (a)/(b). The W4A '26
study *Generated Inaccessible* found that **explicit accessibility requirements in
generation prompts *decreased* rather than improved compliance** — you cannot prompt your
way to an accessible interface. Typical defects: missing semantic structure, generic link
text, missing alt text, chart SVG labels merging into unreadable strings. Automated
audits are insufficient — *"the gap is not between compliant and non-compliant sites but
between a site's code and the experience a screen reader delivers."*

**The benchmark that anchors our thesis — EvoGenUI-Bench** (EMNLP 2026): 150 five-turn
tasks / 750 turns, executed in a browser and graded on screenshots, source + DOM,
actor traces and runtime logs.

> Best of eight models: **74.9% turn pass, 37.3% five-turn episode completion.**
> Adjacent Pass Retention drops to 52.4% on tool-grounded tasks.

Diagnosis: presentation failures concentrate in information architecture; interaction
failures in derived-state propagation and affordance binding. **Single-turn quality does
not predict multi-turn quality, and products live in multi-turn.**

Separately, production failure distribution in the wild: goal misalignment 31%, generic
responses 24%, latency spikes 18% — two of three are not rendering bugs.

### Sources

AI SDK: [RSC overview](https://ai-sdk.dev/docs/ai-sdk-rsc/overview) ·
[RSC→UI migration](https://ai-sdk.dev/docs/ai-sdk-rsc/migrating-to-ui) ·
[Generative UI](https://ai-sdk.dev/docs/ai-sdk-ui/generative-user-interfaces) ·
[Object generation](https://ai-sdk.dev/docs/ai-sdk-ui/object-generation) ·
[dynamicTool](https://ai-sdk.dev/docs/reference/ai-sdk-core/dynamic-tool)
MCP Apps: [SEP-1865](https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp) ·
[announcement](https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/) ·
[spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx) ·
[Claude interactive connectors](https://claude.com/blog/interactive-tools-in-claude)
Anthropic: [structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)
A2UI: [a2ui.org](https://a2ui.org/) · [repo](https://github.com/google/A2UI) ·
[Google announcement](https://developers.googleblog.com/introducing-a2ui-an-open-project-for-agent-driven-interfaces/)
Shopify: [MCP UI — breaking the text wall](https://shopify.engineering/mcp-ui-breaking-the-text-wall)
Google: [Generative UI research](https://research.google/blog/generative-ui-a-rich-custom-visual-interactive-user-experience-for-any-prompt/)
Failure modes: [four-layer defense](https://verygood.ventures/blog/generative-ui-hallucinations-four-layer-defense/) ·
[GenUI latency](https://verygood.ventures/blog/genui-division-of-labor-problem/) ·
[async A2UI precompute](https://flutter.dev/blog/speeding-up-generative-ui-with-async-a2ui)
Evals: [EvoGenUI-Bench](https://arxiv.org/abs/2608.29387) ·
[Generated Inaccessible (W4A '26)](https://dl.acm.org/doi/10.1145/3800424.3800430) ·
[GenCache](https://arxiv.org/pdf/2511.17565) ·
[Agentic AI in the wild](https://arxiv.org/pdf/2605.01604)

---

## 2. Typesafe Jev — evaluation

### What it is

**A model, served only as a hosted API.** Not a framework, not a type system. One weight
set behind `POST https://api.typesafe.ai/v1/systemone`. Current version `jev-1.13.0`.

Docs: *"Jev is TypeSafe's flagship model and the first System One model."* It does not
write replies, produce code, or explain its reasoning — outputs are produced in parallel
rather than sequentially token-by-token.

TypeSafe AI, San Francisco, founded 2024. Emerged from stealth **15 September 2026** with
$40M seed led by DCVC. Founders include Diogo Almeida (ex-OpenAI, ex-Google Brain;
credited by the docs as co-inventor of RLHF). **Roughly two weeks old as a public product
at the time of this evaluation** — that fact should dominate the reading of everything
below.

### The mechanism, and what is genuinely different

Request is `state` + a map of named `questions`; response is a map of `answers`.

| | LLM + JSON schema | Jev |
|---|---|---|
| Schema conformance | Grammar-constrained decode guarantees it | Same guarantee |
| **Per-label probabilities** | Not exposed usably by Anthropic/OpenAI | **Full distribution, sums to 1** |
| **Calibration** | Trained for human preference; known overconfidence | **Trained against outcomes (they call it RLCD)** |
| **Independence across fields** | Autoregressively conditioned on prior fields | **Truly independent evaluation** |
| Latency | ~0.8–13s in their benchmark | **~114ms** |

Rows 2 and 4 are the real, hard-to-replicate deltas. Schema conformance is not a
differentiator — constrained decoding already solves it.

The calibration contract, verbatim: *"Outcomes assigned a probability of 0.2 should
occur about 20% of the time."* With the honest caveat: *"Calibration is measured across
groups of predictions; it does not guarantee that an individual answer is correct."*

### Numbers

**Pricing:** $42 per billion input tokens = **$0.042/Mtok**. Output tokens free (launch
post: *"too cheap to meter"* — which is exactly the phrasing that gets repriced).

**Limits:** 250,000 tokens/sec, 1,200 requests/min, 64k context per request (32k for
state plus the longest single question). Docs carry a live warning that limits *"can
change without notice."*

**Latency — no p50/p95 published.** Docs say *"most queries complete in about 100 ms."*
The best hard datapoint is their `consistency_choice_cookbook` (8-Choice rubric, 15
calls, sampled 2026-09-11):

```
condition                           calls  time/call    cost/call  speed vs  cost vs
claude-haiku-4-5 t=0                   15     3853ms    $0.003498     33.8x    76.1x
claude-haiku-4-5 single-pick t=0       15      992ms    $0.001527      8.7x    33.2x
gpt-5.4-mini single-pick t=0           15      826ms    $0.000936      7.2x    20.3x
gpt-5.5-reasoning                      15    12978ms    $0.041255    113.7x   897.4x
typesafe_choice                        15      114ms    $0.000046      1.0x     1.0x
```

Batching: 13 questions over one document = **0.27s / $0.000497** in one call, versus
2.71s / $0.006090 serial. *"12.2x cheaper, 10.0x faster."*

**Budget ~110–300ms and ~$0.00005–0.0005 per classification call.** Treat the homepage's
"193.6× faster, 244.6× cheaper" as unverified marketing; the table above is what to
build on.

**Accuracy — the weak spot.** TypeSafe publishes **no benchmark tables** as stated policy.
Task-level cookbook results only, all small-n. The most honest and most useful:

> 60 SEC 10-K filings → 75 SIC industry groups, one Choice:
> **39/60 (65%) top-1.** Above 0.9 confidence: **27/30 (90%)**. Below: **12/30 (40%)**.

**The value is in the confidence signal, not the label.** That result is the single best
argument for our gate-first design — and the reason our eval must produce a
confidence-vs-accuracy curve rather than an accuracy number.

### Developer surface

`@typesafe-ai/sdk` v0.6.0, MIT, **zero runtime dependencies**, node ≥ 20, ESM + CJS +
types. Answer types are inferred from the question map, so the label union survives into
a `switch` — useful for a UI router.

```ts
import { choice, TypeSafeClient } from "@typesafe-ai/sdk";

const client = new TypeSafeClient();
const response = await client.systemOne({
  state: { document: "I was charged twice. Please fix this ASAP." },
  questions: {
    category: choice("What is this ticket about?", {
      billing: null, technical: null, other: null,
    }),
  },
});
response.answers.category.choice;  // typed as keyof the options
```

Defaults: `timeout: 10000` **per attempt with no total retry budget**, backoff honoring
`retry-after`. Python SDK is further along (0.7.2) and carries nearly all doc examples.

### Documented failure modes

TypeSafe publishes a `/model-jaggedness/jev-1.13` page naming nine failure modes. A
strong credibility signal. The ones that bite us:

1. **Literal reading** — *"answers the question you wrote, not the one you meant."*
   Negations and scoping words are read at face value.
2. **Context rot, despite the parallelism claim** — *"accuracy falls as the state grows
   with content unrelated to the decision."* This **contradicts the introduction's** claim
   that added questions do not cause context rot. The immunity is across *questions*, not
   across *state size*. Hence our compact state projection.
3. **No structural invariants** — the same question scores 0.22 as a Noul and `no` at
   0.99 as a Choice; a question plus its negation as two Nouls sums to **1.19**. *"Don't
   carry a threshold tuned on a Noul over to a Choice."*
4. **Prompt injection** — *"jev-1.13 does not treat it as hostile by default… an injected
   instruction can move the answer. We expect to improve on this in the future."*
5. Math, counting and date comparison unreliable — keep in code.

**Additional limits:** text only (no multimodal), English-primary, no streaming, no batch
API, no webhooks, no fine-tuning, no eval tooling. **Aliases move under you** — pin
`jev-1.13.0`, never `jev-latest`, since thresholds are tuned per version. Hosted only: no
self-host, no VPC, ZDR is enterprise-only, **no SOC 2 and no data-residency language
anywhere** in the 920 KB docs corpus. No MCP server exists; no Vercel AI SDK provider
exists — our adapter is ~50 lines.

### Verdict

**Fit is excellent on paper.** Intent routing over a closed label space with a confidence
gate is exactly what this model was built for, and 114ms / $0.00005 is a regime an LLM
cannot reach. The probability distribution is the thing we actually build on: render the
top intent immediately, use a strong runner-up to pre-warm or offer an alternate
affordance. That is not available from Claude or OpenAI today.

**Maturity is not.** Two weeks public, pre-1.0 SDKs, volatile rate limits, possibly
subsidized pricing, no SLA, no compliance certifications, support via Discord.

We proceed deliberately without a fallback wrapper — see
[ADR 0002](decisions/0002-jev-direct.md).

### Sources

[docs.typesafe.ai](https://docs.typesafe.ai/introduction) (introduction, system-one,
models, api, confidence, primitives/choice, patterns/intent-routing,
model-jaggedness/jev-1.13, sdk/javascript, cookbooks/classification_using_confidence,
cookbooks/consistency_choice_cookbook, cookbooks/parallel_questions) ·
[typesafe.ai manifesto](https://typesafe.ai/manifesto) ·
[launch post](https://typesafe.ai/blog/introducing-system-one-models-and-jev) ·
[antibenchmaxxing](https://typesafe.ai/blog/antibenchmaxxing) ·
[funding coverage](https://finance.yahoo.com/technology/ai/articles/typesafe-ai-emerges-stealth-40m-190000776.html) ·
[Width.ai independent analysis](https://www.width.ai/post/what-is-jev-ai-typesafe) ·
[npm](https://www.npmjs.com/package/@typesafe-ai/sdk)

---

## 3. What we inherit from `taxfix-assistant`

Repo: [`barancan/taxfix-assistant`](https://github.com/barancan/taxfix-assistant) —
Next.js 16, React 19, TS strict, Tailwind v4, Zod 4, 67 Vitest tests.

### What it got right, and we keep

**The trust boundary is real and enforced by structure, not convention.** The LLM handles
language, extraction and phrasing; a pure deterministic engine owns every legally
material decision. `src/domain/**` imports no React, no provider SDK, no Supabase, no PDF
code.

**Serializable cards.** Messages store only `{skillId, type, props}` — no JSX in state.
Rendering is a dispatch through a registry. This is the direct ancestor of our flat
component list.

**Closed-allowlist citations.** `getCitations(a.relatedSourceIds)` resolves against a
committed corpus; unknown ids are silently dropped, so hallucinated sources are
impossible by construction.

**Confidence can only suppress.** The answer renders only if
`grounded && passesThreshold(...) && citations.length >= 1`. Model self-confidence never
feeds a decision.

**Structured output as the only channel.** Two forced tools (`classify_and_answer`,
`record_extracted_invoice_fields`), every output Zod-gated.

**Honest self-documentation** — `docs/limitations.md` and `docs/ai-dev-log.md` record
what was rejected and why (LangChain, vector DB, headless-browser PDF, letting the LLM
decide tax).

### The seam we are filling

```ts
// src/app/assistant/page.tsx
const activeSkill = SKILLS[0]!; // single active skill for now; intent routing later
```

The skill-plugin architecture was built and left unexercised — one skill registered, the
first one hard-selected, intent routing deferred. **dino is that TODO, generalized.**

### What we fix

| taxfix limitation | dino |
|---|---|
| **No streaming** — every turn is a blocking round trip behind a fake typing indicator | AI SDK UI with typed tool parts; skeleton from partial args |
| **Intent routing vestigial** — `SKILLS[0]`, TODO comment | The Intent Resolver is the centrepiece |
| **Heuristic detours** — `if (text.trim().endsWith("?"))` decides routing mid-flow | Calibrated classification |
| **Scripted state machine, not an agent** — canned strings in a `SCRIPT` record, limited off-script recovery | Mode + surface composition; the ladder handles off-script by dropping to text |
| **Transcript is component state only** — refresh loses the conversation | Surface state is persisted and revisioned |
| **Two provider SDKs, duplicated schemas** — Zod plus hand-maintained JSON Schema mirrors that can drift | Zod is the single source; JSON Schema is generated |

---

## 4. Monogram — design read

[monogram.ai](https://www.monogram.ai/) — a consumer iOS app, San Mateo, $40M seed led by
DST Global and Lux Capital. App Store category **Lifestyle**, notably not Productivity.

**Their claim:** *"Monogram is not a chatbot. Instead, it responds to any question you
have with a visual and interactive answer — instantly."* The technology *"generates an
entire user interface on the fly, in just a few seconds."*

From the manifesto: *"UI-first, because seeing beats reading."* · *"Reading is work.
Seeing is instinct."* · on the status quo, *"its interface feels like a command line
system from the 1980s… useful, but it's also homework."* · closing with a claimed
lineage: *"Engelbart gave us the mouse. Jobs gave us multi-touch. Andreessen gave us the
browser. The question now is: who will give AI its face?"*

Structurally they claim a lineage rather than a feature list, in a plainspoken register,
and frame the entire product in domestic, low-stakes tasks. No benchmark, no model name,
no "agentic."

### Where we align and where we diverge

**Align:** the diagnosis (chat is a command line with better manners), the refusal to be
a chatbot, and the aesthetic decision to keep all saturation in generated content.

**Diverge, deliberately, and we should say so out loud rather than drift:**

- They are consumer lifestyle at phone width; we are a work tool carrying data. Denser.
- Their content is lifestyle imagery; ours is evidence. We need a real
  data-visualization palette they never had to build.
- **They bet on no transcript at all. We keep one, demoted to an instrument.** Ambient
  systems fail loudly, and the escape hatch is load-bearing in a work context where being
  wrong costs the user real time.

Measured design values are recorded in [`03-design-tokens.md`](03-design-tokens.md).

**Caveat on this read:** it is of their *marketing site*, not the app. The in-app
generated card grammar appears only inside video elements and was not decoded. The press
kit is the better next source if we want the real app surface.

### Sources

[monogram.ai](https://www.monogram.ai/) · [manifesto](https://www.monogram.ai/manifesto) ·
[launch post](https://www.monogram.ai/blog/introducing-monogram) ·
[press](https://www.monogram.ai/press)

> **Note.** `monogram.io` is a different company (an Atlanta AI/web studio). Do not
> conflate them.
