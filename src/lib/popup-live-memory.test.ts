import { describe, expect, it } from "vitest";
import { createRetrievalMetrics, liveCompression } from "./popup-live-memory";
describe("Popup Live memory accounting", () => {
  it("retains recent history with headroom for new turns", () => {
    expect(Number(liveCompression.slidingWindow.targetTokens)).toBeLessThan(Number(liveCompression.triggerTokens));
  });
  it("distinguishes repeated source deliveries and resets only turn counters", () => {
    const m = createRetrievalMetrics();
    m.record({ evidence: "abc" }); m.beginTurn(); m.record({ evidence: "abc" });
    expect(m.snapshot()).toEqual({ totalCalls: 2, totalChars: 6, turnCalls: 1, turnChars: 3, repeatedCalls: 1 });
  });
  it("counts failed lookups without inventing evidence", () => {
    const m = createRetrievalMetrics(); m.record({});
    expect(m.snapshot()).toEqual({ totalCalls: 1, totalChars: 0, turnCalls: 1, turnChars: 0, repeatedCalls: 0 });
  });
});
