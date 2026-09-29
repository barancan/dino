/**
 * dino data-visualization palette.
 *
 * Derived per the `dataviz` skill's method — NOT improvised, NOT the skill's own
 * brand-neutral reference instance. The design doc (Docs/03-design-tokens.md
 * §"Data visualization palette") is explicit that the accent set seeds the
 * categorical scale but "is not itself a data palette"; this module is the
 * derivation.
 *
 * Method, in order:
 *   1. Each of the 8 accent hues (Docs/03-design-tokens.md's "accent set") was
 *      re-stepped in OKLCH — same hue angle, lightness/chroma moved into the
 *      mode's band (light L 0.43-0.77, dark L 0.48-0.67; chroma floor 0.10) —
 *      because several accents (amber L=0.878, green L=0.725) sit outside the
 *      light band as authored for UI/content use, not chart marks.
 *   2. All 8! = 40,320 orderings of the 8 stepped hues were evaluated against
 *      BOTH the light (#ffffff) and dark (#0a0a0a) surfaces simultaneously,
 *      scoring each by the worst adjacent-pair CVD Delta E (OKLab x100, Machado-
 *      Oliveira-Fernandes 2009 severity 1.0, protan+deutan), subject to the
 *      normal-vision floor (worst adjacent Delta E >= 15) holding in both modes.
 *   3. Among orderings clearing every gate, the search was further constrained so
 *      the first three slots are ALSO pairwise (all-pairs, not just adjacent)
 *      CVD-safe in both modes — the series cap for scatter/bubble/choropleth/
 *      small-multiples forms, where any two marks can be neighbours.
 *
 * Full validator output (run against this skill's scripts/validate_palette.js):
 *
 *   LIGHT, surface #ffffff, adjacent pairs:
 *     Lightness band   PASS (all 8 inside 0.43-0.77)
 *     Chroma floor     PASS (all 8 >= 0.10)
 *     CVD separation   PASS — worst adjacent #ed0490<->#d50213 dE 13.7 (>= 8 target)
 *     Normal-vision    PASS — worst adjacent dE 15.7 (>= 15 hard floor)
 *     Contrast         WARN — #c6a007 (amber, slot 8) at 2.49:1, below 3:1.
 *                       Relief required: MetricTile and chart components must
 *                       ship a visible direct label wherever amber is used as a
 *                       fill/mark, never color alone. This WARN is the reason
 *                       every categorical mark in this catalog ships a legend.
 *
 *   DARK, surface #0a0a0a, adjacent pairs:
 *     Lightness band   PASS · Chroma floor PASS
 *     CVD separation   PASS — worst adjacent #b08e05<->#ff1b9c dE 13.6
 *     Normal-vision    PASS — worst adjacent dE 15.8
 *     Contrast         PASS — all 8 >= 3:1
 *
 *   Slots 1-3 (green, purple, cyan), ALL-PAIRS, both modes:
 *     CVD separation   PASS — worst pair dE 15.1 light / 13.8 dark
 *     Normal-vision    PASS — worst pair dE 16.4 light / 17.0 dark
 *     Contrast         PASS — all >= 3:1
 *
 *   The full 8 fail --pairs all in both modes (as any ordering must, per the
 *   skill's documentation of the reference palette — 8 hues cannot clear the
 *   all-pairs floor). That failure is the series cap, not a bug: components
 *   needing all-pairs safety (scatter, bubble, small multiples) MUST fold to
 *   "Other" or facet past 3 series (`VIZ_ALL_PAIRS_SAFE_COUNT`).
 *
 * Sequential (magnitude) and diverging (polarity) ramps below reuse the
 * un-reordered blue/red hue angles from the same accent set, stepped for
 * monotone lightness rather than CVD-checked (per the skill: the categorical
 * validator does not apply to sequential/diverging ramps — the check there is
 * lightness monotonicity, which holds by construction below).
 *
 * Status is a small fixed scale, deliberately distinct from the categorical
 * slots, and — per the skill — ALWAYS paired with an icon + label. `warning` at
 * 2.24:1 on light is sub-3:1 by design (yellow/amber inherently reads low-
 * contrast); the icon+label pairing is the mitigation, never color alone.
 */

export interface ThemedColor {
  light: string;
  dark: string;
}

export type SeriesName =
  | "green"
  | "purple"
  | "cyan"
  | "orange"
  | "blue"
  | "red"
  | "pink"
  | "amber";

/** Fixed categorical order — never cycled, never re-sorted per chart. */
export const VIZ_CATEGORICAL: ReadonlyArray<{ name: SeriesName; color: ThemedColor }> = [
  { name: "green", color: { light: "#00a146", dark: "#07a84a" } },
  { name: "purple", color: { light: "#9910f0", dark: "#ab48fe" } },
  { name: "cyan", color: { light: "#0296b0", dark: "#0c9cb8" } },
  { name: "orange", color: { light: "#d65c05", dark: "#df6004" } },
  { name: "blue", color: { light: "#036fff", dark: "#3d87fe" } },
  { name: "red", color: { light: "#d50213", dark: "#ef0317" } },
  { name: "pink", color: { light: "#ed0490", dark: "#ff1b9c" } },
  { name: "amber", color: { light: "#c6a007", dark: "#b08e05" } },
];

/**
 * The first N slots of `VIZ_CATEGORICAL` that clear the harder ALL-PAIRS CVD
 * check (not just adjacent) in both modes. Scatter, bubble, choropleth and
 * small-multiples forms — where any two marks can sit side by side — must cap
 * their series count here; past it, fold into "Other" or facet.
 */
export const VIZ_ALL_PAIRS_SAFE_COUNT = 3;

/** Slot N (1-indexed, matching the skill's "slot 1..N" language) for `mode`. */
export function seriesColor(index: number, mode: "light" | "dark"): string {
  const slot = VIZ_CATEGORICAL[(index - 1) % VIZ_CATEGORICAL.length];
  if (!slot) throw new Error(`No categorical slot for index ${index}`);
  return slot.color[mode];
}

/** Sequential (magnitude): one hue (blue), monotone light -> dark. Anchor
 *  flips in dark mode — low magnitude sits near ITS surface in both modes. */
export const VIZ_SEQUENTIAL_BLUE: Record<"100" | "300" | "500" | "600" | "700", ThemedColor> = {
  "100": { light: "#dce9fd", dark: "#0c1a31" },
  "300": { light: "#98bffe", dark: "#093d8b" },
  "500": { light: "#3881f6", dark: "#1969e3" },
  "600": { light: "#0059d2", dark: "#4b94ff" },
  "700": { light: "#00369f", dark: "#87beff" },
};

/** Diverging (polarity): blue (positive) <-> red (negative), gray midpoint. */
export const VIZ_DIVERGING = {
  positive: {
    "300": { light: "#98bffe", dark: "#093d8b" },
    "500": { light: "#3881f6", dark: "#1969e3" },
    "700": { light: "#00369f", dark: "#87beff" },
  },
  negative: {
    "300": { light: "#f9aea4", dark: "#8a050b" },
    "500": { light: "#d8000c", dark: "#e60011" },
    "700": { light: "#820000", dark: "#ff8779" },
  },
  midpoint: { light: "#e5e5e5", dark: "#262626" } satisfies ThemedColor,
} as const;

/** Status: a fixed, reserved scale — never a categorical series. Every use in
 *  this catalog pairs a status color with an icon and a text label. */
export const VIZ_STATUS = {
  good: { light: "#008130", dark: "#20a04e" },
  warning: { light: "#dfa300", dark: "#d59900" },
  serious: { light: "#dd5400", dark: "#ec6100" },
  critical: { light: "#bb061e", dark: "#de3b3d" },
} satisfies Record<string, ThemedColor>;

export const VIZ_CHART_CHROME = {
  gridline: { light: "#e1e0d9", dark: "#2c2c2a" },
  axis: { light: "#c3c2b7", dark: "#383835" },
} satisfies Record<string, ThemedColor>;
