/**
 * @dino/core contracts.
 *
 * DATA contracts get Zod schemas with inferred types, because they cross a
 * boundary and must be gated. BEHAVIOURAL contracts stay TypeScript interfaces —
 * a function table is not something Zod can meaningfully validate.
 *
 * Generic over `I`, the developer's intent taxonomy, captured once by
 * `defineIntents()` and defaulting to `string` everywhere so the engine compiles
 * without a parameter. Frozen at M3, not before (ADR 0008).
 */
export * from "./surface";
export * from "./intent";
export * from "./component";
export * from "./lifecycle";
export * from "./tool";
export * from "./frame";
export * from "./layout";
