/**
 * dino app shell (Agent G, scoped to MONITOR per ADR 0008). See README.md
 * for the composer/shell boundary and Docs/composer-shell.md for what this
 * looked like once built.
 */
export { Shell } from "./Shell";
export { Onboarding } from "./Onboarding";
export { SurfaceRenderer } from "./SurfaceRenderer";
export { DegradedState } from "./DegradedState";
export { AttentionActionRow, type ActionPort } from "./AttentionActionRow";
export { buildMonitorColdStart, ROOT_ID, ATTENTION_ID, ATTENTION_SLOT, STATUS_SLOT } from "./monitorColdStart";
export { attentionListProps, attentionItemToRecord, ATTENTION_RULE_LABEL } from "./attentionView";
export { statusRollupProps } from "./statusRollup";
export { attentionSyncPatches } from "./liveSync";
export { getCachedAttention, resetAttentionCache } from "./attentionCache";
export { dispatchManipulation, type ManipulationDispatch } from "./manipulate";
export { gate, type Gate, type GateResult, type GatePrimary } from "./confidenceGate";
export { createFreezeQueue, reportInteraction, submitExternalBatch, type FreezeQueue } from "./interactionFreeze";
export { readNdjson } from "./ndjson";
