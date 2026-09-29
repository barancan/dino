import { describe, expect, it } from "vitest";
import { isIntentFailure } from "@/contracts/intent";
import { createFixtureCredentialStore } from "@/resolver/credential-store.fixture";
import type { SystemOneCaller } from "@/resolver";
import successResponse from "@/resolver/fixtures/success-response.json";
import { UTTERANCE_CORPUS } from "../corpus/utterances";
import { failureBreakdown, runCorpus, runCorpusItem } from "./resolver-harness";
import { selectCredentialSource } from "./credential-sources";

describe("resolver-harness against the REAL resolveIntent", () => {
  it("honestly reports not_configured when no typesafe secret exists (today's actual state)", async () => {
    const result = await runCorpusItem(UTTERANCE_CORPUS[0]!, { credentialStore: createFixtureCredentialStore() });
    expect(isIntentFailure(result.outcome)).toBe(true);
    if (isIntentFailure(result.outcome)) {
      expect(result.outcome.reason).toBe("not_configured");
    }
  });

  it("selectCredentialSource resolves to the unconfigured fixture when TYPESAFE_API_KEY is unset", () => {
    const original = process.env.TYPESAFE_API_KEY;
    delete process.env.TYPESAFE_API_KEY;
    try {
      const source = selectCredentialSource();
      expect(source.live).toBe(false);
      expect(source.label).toBe("unconfigured");
    } finally {
      if (original !== undefined) process.env.TYPESAFE_API_KEY = original;
    }
  });

  it("runs a full corpus batch through resolveIntent and produces one result per item", async () => {
    const sample = UTTERANCE_CORPUS.slice(0, 12);
    const results = await runCorpus(sample, { credentialStore: createFixtureCredentialStore() });
    expect(results).toHaveLength(sample.length);
    expect(results.every((r) => isIntentFailure(r.outcome))).toBe(true);
    const breakdown = failureBreakdown(results);
    expect(breakdown.not_configured).toBe(sample.length);
  });

  it("with a fake caller injected, resolveIntent runs for real end to end (proves the harness's live path works)", async () => {
    // Same recorded fixture Agent D's own resolve.test.ts uses — a real,
    // validated `systemOne` response shape, not hand-rolled.
    const fakeCaller: SystemOneCaller = async () => successResponse as never;
    const store = createFixtureCredentialStore({ typesafe: { secret: "test-secret" } });
    const result = await runCorpusItem(UTTERANCE_CORPUS[0]!, { credentialStore: store, caller: fakeCaller });
    expect(isIntentFailure(result.outcome)).toBe(false);
    if (!isIntentFailure(result.outcome)) {
      expect(result.outcome.mode.choice).toBe("INVESTIGATE");
      expect(result.outcome.mode.confidence).toBe(0.82);
    }
  });
});
