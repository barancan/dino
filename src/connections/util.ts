/** Small shared helpers, kept dependency-free. */

/** Normalizes any thrown value into a readable message. */
export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

/** Caps a string at `max` characters, marking truncation. Used for provider error
 *  bodies, which can otherwise be arbitrarily long HTML/JSON. */
export function truncate(text: string, max = 300): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed;
}
