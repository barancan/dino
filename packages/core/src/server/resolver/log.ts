/**
 * Structured log entry. Recorded on EVERY resolver call, success or
 * failure — failures are data, not noise (ADR 0002).
 *
 * Deliberately excludes the projection and the raw answers: both contain
 * user content, and "never log the projection text" is a hard constraint,
 * not a style preference. Moved verbatim from
 * `feature/poc-implementation`'s `src/resolver/log.ts`.
 */
export interface ResolverLogEntry {
  latencyMs: number;
  modelVersion: string;
  outcome: "success" | "failure";
  /** Present only on failure; still just the enum tag, never `detail`,
   *  which can quote adversarial or otherwise sensitive input back. */
  failureReason?: string;
  eventKind: "utterance" | "manipulation" | "ambient";
}

export type ResolverLogger = (entry: ResolverLogEntry) => void;

/** Default logger: structured, single-line, stdout. Swappable per call. */
export const defaultLogger: ResolverLogger = (entry) => {
  // eslint-disable-next-line no-console -- this IS the structured log sink.
  console.log(JSON.stringify({ scope: "resolver", ...entry }));
};
