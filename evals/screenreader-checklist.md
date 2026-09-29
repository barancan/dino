# Manual screen-reader traversal checklist

Spec item 8: "automated axe per mode, **plus a documented manual
screen-reader traversal checklist** — automated audits are known to pass
pages that fail real users." `evals/lib/accessibility.ts` is the automated
half (axe-core over every catalog component, per mode). This is the manual
half, and it cannot be automated — `Docs/02-research.md` §1's own citation of
the W4A '26 *Generated Inaccessible* study is the reason why: *"the gap is
not between compliant and non-compliant sites but between a site's code and
the experience a screen reader delivers."* Axe checking the DOM shape proves
nothing about what VoiceOver or NVDA actually says.

**This checklist has not been run yet.** No interactive screen-reader
session is available in the environment this eval harness was built in —
this is the instrument, ready for a person to run it against the real app
once Agent G's shell exists. Run it at least once per Tier 1 component, and
again after any change to a `ComponentSpec.render`.

## Setup

- macOS: VoiceOver (Cmd+F5). Windows: NVDA (free) or JAWS.
- One pass in Safari + VoiceOver, one pass in Chrome/Firefox + NVDA — the two
  most different rendering/AT pairings catch different bugs.
- Keyboard only. Unplug the mouse, or don't touch it.

## Per-component pass (repeat for every Tier 1 primitive)

1. **Landmark/heading navigation** — can you jump straight to this
   component using the screen reader's rotor/elements list (headings, tables,
   forms), without linearly reading everything before it?
2. **Name and role announced correctly** — does the screen reader announce
   what the element *is* (table, button, checkbox, textbox) and a name that
   matches what's visually labeled? (`RecordList`'s `caption`,
   `Timeline`'s `caption`+`subject`, `MetricTile`'s `label` are the
   contract's accessible names — confirm they're what's actually spoken.)
3. **Tab order matches visual order** — no surprises jumping backward or
   sideways.
4. **Every interactive affordance is reachable and operable by keyboard
   alone** — sort buttons (`RecordList`), expand/collapse (`DeltaList`,
   `SourceTrace`), approve/reject (`ProposalCard`), the draft textarea
   (`DraftEditor`). Operate each one; confirm the screen reader announces the
   state change (sorted ascending/descending, expanded/collapsed, approved).
5. **State changes are announced, not just visible** — this is
   ADR 0006's "changes are perceptible" requirement, screen-reader side. A
   value that updates (`changed: true` on a `RecordList` row) should be
   announced on next focus/read, not only shown via a background-color
   change a screen reader can't see.
6. **No information is color-only** — every status (`StatusBadge`), delta
   direction (`DeltaList`'s up/down arrow) and priority must be readable from
   the announced text alone. Confirm by disabling CSS or muting the visual
   display and reading through with the screen reader alone.
7. **Empty and error states are announced** — `emptyState`
   (`role="status"`) should interrupt appropriately; `ProposalCard`'s
   `errorMessage` (`role="alert"`) should announce immediately, unprompted.
8. **Live-data updates don't steal focus** — per ADR 0006, an external
   change should never move focus or yank the screen reader's reading
   position out from under an in-progress interaction. Start reading a
   `RecordList`, trigger a simulated external change, and confirm the
   screen reader's position holds.

## Cross-cutting passes

- **Full ambient cold-start traversal**: from a fresh load, can you
  understand, using ONLY the screen reader, what needs your attention today
  — with no sighted assistance at all?
- **One full task end to end**: pick one task from
  `evals/corpus/tasks.ts` (e.g. `refine-issue-102`) and complete every turn
  using only the screen reader plus the chat text box (never the mouse).
  Note every point where you had to guess, backtrack, or fall back to
  looking at the screen.
- **DraftEditor round trip**: type a draft, add a citation chip, remove a
  citation chip, submit — confirm every step is legible.
- **ProposalCard approval gate**: confirm the summary is read BEFORE the
  Approve/Reject buttons are reachable, never after (a screen reader user
  should never be able to tab past the buttons before hearing what they'd be
  approving).

## Recording results

For each run: date, AT + browser pairing, component/task, pass/fail per
step above, and a one-line note on anything that required "looking to
understand" — that note is the finding, more than the pass/fail count.
