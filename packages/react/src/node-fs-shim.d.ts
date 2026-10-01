/**
 * A tiny, local ambient declaration for the one `node:fs` function
 * `styles.tokens.test.ts` needs (`readFileSync`, called with a `URL` and
 * `"utf8"`) — not the real `@types/node` (not installed for this package;
 * this is `@dino/react`, which must stay buildable without any Node-only
 * typing leaking into its own public surface). Vitest runs this file under
 * real Node, so the runtime import is real; only the TYPE is a minimal
 * local stand-in.
 */
declare module "node:fs" {
  export function readFileSync(path: string, encoding: "utf8"): string;
}
declare module "node:path" {
  export function dirname(path: string): string;
  export function join(...segments: string[]): string;
}
declare module "node:url" {
  export function fileURLToPath(url: string): string;
}
