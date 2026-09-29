# dino — Design Language

Derived from the Monogram design read ([`02-research.md` §4](02-research.md)), adapted
for a work tool. Values below marked **[measured]** were read out of Monogram's compiled
CSS; **[ours]** are decisions we are making.

> **The governing idea: achromatic chrome, saturated content.** Monogram keeps a vivid
> accent palette compiled in and uses **none of it** in page chrome. The shell never
> competes with the answer. We adopt this wholesale — it matters more for us than for
> them, because our generated content is evidence and must be the only thing with colour.

---

## Color

**[measured]** Never pure black, never pure white — for text or background.

```css
@theme {
  /* canvas + ink */
  --color-background:         #ffffff;   /* dark: #0a0a0a */
  --color-content-primary:    #1f1f1f;   /* dark: #ededed */
  --color-content-secondary:  #4a4a4a;   /* dark: #949494 */
  --color-content-tertiary:   #555555;   /* dark: #c7c7c7 */

  /* surfaces + edges */
  --color-surface-secondary:  #f5f5f5;   /* dark: #141414 */
  --color-border:             #e5e5e5;   /* dark: #262626 */
  --color-border-subtle:      #00000012; /* dark: #ffffff1a  — alpha, so it works
                                            over any surface */
}
```

**[measured]** Derive body text as `color-mix(in oklab, var(--color-content-primary) 90%,
transparent)` rather than picking a second grey. One ink, one dilution.

**[measured]** Give exactly **one region a warm temperature shift**, so the app has a
"back of house" that feels different without introducing a brand colour. Monogram uses
its footer: surface `#f5f4f0`, ink `#2c2a26`, watermark `#ebe9e1`.
**[ours]** We use this for the transcript rail — it should feel like a different room
from the canvas.

**[measured]** The accent set, reserved **exclusively** for generated content:

```
blue #3080ff · green #00c758 · orange #fe6e00 · red #e40014
pink #f6339a · purple #ac4bff · cyan #00b7d7 · amber #ffd236
```

### Data visualization palette — **[ours]**, derived by agent C

Built, not improvised. Each of the eight accent hues was re-stepped in OKLCH into the
light and dark lightness/chroma bands, then all 8! orderings were searched for the one
maximizing worst-case adjacent separation under colour-vision deficiency **in both themes
at once**:

```
green → purple → cyan → orange → blue → red → pink → amber
```

Adjacent-pair CVD ΔE 13.7 light / 13.6 dark against a target of ≥8. Normal-vision floor
15.7 / 15.8 against a hard floor of 15 — passing, but tight.

**`VIZ_ALL_PAIRS_SAFE_COUNT = 3`.** Only the first three slots clear the harder all-pairs
check, so scatter, bubble and small-multiple forms cap at three series. More than that and
non-adjacent pairs start colliding under CVD.

**One documented warning:** amber in light mode is 2.49:1, below the 3:1 target. It is
kept, under a relief rule — **every use ships a visible text label and never encodes
meaning in colour alone.** Recorded here rather than silently accepted.

Note that blue, the most brand-ish accent, lands at slot 5. Slot order is purely a
CVD-safety artifact and deliberately not an aesthetic ranking.

### Original brief — the palette was not yet designed

Monogram never needed one; their content is lifestyle imagery. Ours is evidence, so we
need a real system: categorical, sequential and diverging ramps, validated for
contrast and for colour-vision deficiency, coherent in both themes.

**This must not be improvised.** The agent building the primitives is required to derive
it properly (see the implementation spec) rather than hand-picking hex values. The
accent set above seeds the categorical scale; it is not itself a data palette.

---

## Typography

**[measured]** One family, **Inter Variable**. Two weights do everything: **600** for UI
and headlines, **400** for prose. No 700, no light.

**[measured] No monospace, no uppercase, no letterspaced labels anywhere.** This is the
deliberate opposite of terminal-chic AI aesthetics, and it is a large part of why their
product reads as a product rather than a dev tool. We hold this line even though we are
a work tool — *especially* because we are a work tool.

**[measured]** Negative tracking is the signature:

| Context | Tracking |
|---|---|
| Display ≥ 40px | `-0.05em` |
| UI 16–20px | `-0.025em` |
| Button / chip labels | `-0.32px` (Apple's SF optical tracking at ~17px, ported to Inter) |

**[measured]** Type scale: heading-1 40→72px · heading-2 30→60px · heading-3 20→24px ·
body 20 / 18 / 16 / 14 / 12px. Display line-height 1.0–1.1.

**[measured]** Line-length caps expressed in `ch`, not px — headline 18ch, subhead 28ch.
**[ours]** Prose in the transcript rail caps at 64ch; data surfaces are uncapped.

**[measured]** `antialiased` plus `font-synthesis: none`.

---

## Shape and elevation

**[measured] Pill-first.** `border-radius: 99px` on every button, chip and nav control.
Rectangular radii (8–16px) are reserved for content cards. One large radius (48px) where
a container meets the viewport edge.

**[measured]** Elevation is a **graduated three-layer stack at 5–6% alpha**, never one
blurry shadow:

```css
box-shadow:
  0 12px 16px #0000000d,   /* ambient */
  0 6px 8px   #0000000f,   /* mid     */
  0 1px 1.5px #0000000f;   /* contact hairline */
```

**[measured]** Floating elements are glass: `background: rgb(255 255 255 / 0.85)` with
`backdrop-blur-md`, stepping to `/0.75` under `@supports (backdrop-filter: blur(0))`.

---

## Motion

The most transferable part of the muse, and the highest return on effort.

**[measured] Press ≠ release.** The single best detail on their site:

```css
transition: transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1);
&:active { transform: scale(0.95); transition-duration: 0ms; }
/* icon buttons: scale(0.90) */
```

The press is **instant**; the release springs back over 300ms with a 1.56 overshoot.

**[measured] Stream by word, not by character.** Each word in its own
`display: inline-block; white-space: pre` span, animating `translateY(6px) → 0` and
`opacity 0 → 1` over `300ms ease-out`, staggered. Words rise into place. It reads as
composed thought rather than a teletype — and it suits our architecture, where the model
is composing rather than typing.

**[measured] Disclosure without measuring:** animate `grid-template-rows: 0fr → 1fr` over
`300ms cubic-bezier(0.22, 1, 0.36, 1)`, opacity trailing at 200ms.

**[measured] Progress lives inside the control**, as a fill sweeping through the pill
(`position: absolute; inset-y: 0; left: 0; border-radius: inherit`), never a separate bar.
**[ours]** We use this for the composer's progress — the surface is thinking *in* the
affordance you touched.

**[measured] Hover changes colour only.** Scale and spring are reserved for press.
`touch-manipulation` on everything tappable.

**[measured]** Horizontal rails feather at the edges with
`mask-image: linear-gradient(to right, transparent 0, black 28px, black calc(100% - 28px), transparent 100%)`
— no arrows, no scrollbars.

**[measured]** Default transition `150ms cubic-bezier(.4, 0, .2, 1)`. Anything that
should feel physical gets 300–400ms with overshoot.

---

## Layout

**[measured]** Base spacing unit `0.25rem`. Content column `max-width: 1000px`,
`padding-inline: 24px`.

**[measured]** Compute surfaces from viewport math with **named variables for every fixed
chrome band**, and use `svh` rather than `vh`:

```css
--rail-width: 360px;
--composer-height: 88px;
--canvas-height: clamp(360px, calc(100svh - var(--composer-height) - 48px), 1200px);
```

### Divergences from the muse — **[ours]**

| | Monogram | dino |
|---|---|---|
| Density | Consumer, phone-width, generous | **Denser** — we carry tables and timelines |
| Column | 1000px, content is imagery | Canvas is fluid; the rail is fixed and capped at 64ch |
| Transcript | **None.** Their bet is no transcript at all | **Kept, demoted to an instrument.** The escape hatch is load-bearing in a work context |
| Colour | No data viz needed | A real data-visualization system is required |

---

## Implementation notes

- Tokens live in one Tailwind v4 `@theme` block. **Every colour is defined for both
  themes**; dark mode is authored, not derived.
- `body` gets an explicit background — never inherited.
- No component may hard-code a hex value. A synthesized (Tier 3) component that does so
  is rejected at the promotion gate.
- The spec page renders every primitive at every variant in both themes side by side, so
  a token change is visually diffable in one screen.
