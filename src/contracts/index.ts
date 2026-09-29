/**
 * dino shared contracts. FROZEN after Wave 0.
 *
 * Every package compiles against this and nothing else shared. If a contract is
 * genuinely wrong, stop and raise it — a change here invalidates other agents'
 * work in flight.
 *
 * Convention: DATA contracts get Zod schemas with inferred types, because they
 * cross a boundary (model output, stored state, API payloads) and must be gated.
 * BEHAVIOURAL contracts stay TypeScript interfaces — a function table is not
 * something Zod can meaningfully validate.
 */
export * from "./surface";
export * from "./intent";
export * from "./credentials";
export * from "./provider";
export * from "./lifecycle";
export * from "./component";
export * from "./pack";
export * from "./action";
