import Link from "next/link";

/**
 * "With nothing configured, the cold start is a legible onboarding surface
 * pointing at /settings — not an error, not a blank canvas. This is the
 * first thing anyone sees; treat it as a designed screen." (Agent G
 * requirement 3.)
 *
 * `/settings` (Agent I) has not landed in this worktree — Wave 2 stage "2a"
 * (I, H) runs in parallel with this vertical slice, not before it (ADR
 * 0008's dependency table). Linking to it anyway is still correct: this
 * package's job is to point at the right place, not to build I's page. See
 * Docs/composer-shell.md, "What I could not do".
 */
export function Onboarding({ reason }: { reason: "no_connections" | "linear_unreachable"; detail?: string }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-start justify-center gap-6 px-6 py-16">
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-[-0.32px] text-content-tertiary">dino</p>
        <h1 className="text-3xl font-semibold tracking-[-0.025em]">Nothing is connected yet</h1>
      </div>
      <p className="max-w-[64ch] text-base text-content-secondary">
        {reason === "no_connections"
          ? "This workspace opens on a live view of what needs you — Linear issues assigned to you, mentions, things going stale. Connect Linear to see it, and Anthropic (or OpenAI) plus Typesafe to ask it questions and click through it."
          : "Linear is configured but couldn't be reached — see Settings for the exact error. Once it's fixed, this becomes your morning view: what needs you, ranked, with why."}
      </p>
      <Link
        href="/settings"
        className="dino-press rounded-pill bg-content-primary px-5 py-2.5 text-sm font-medium text-background hover:opacity-90"
      >
        Go to Settings
      </Link>
      <p className="text-xs text-content-tertiary">
        Nothing is indexed and no key is stored until you add one here — see Docs/01-architecture.md, &quot;Connections and configuration&quot;.
      </p>
    </main>
  );
}
