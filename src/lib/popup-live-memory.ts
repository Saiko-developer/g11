// Bounded, session-local retrieval accounting. Never suppress source evidence:
// provider sliding-window compression may have evicted an earlier tool response.
export const liveCompression = { triggerTokens: "12000", slidingWindow: { targetTokens: "8000" } };
export function createRetrievalMetrics() {
  const seen = new Set<string>();
  let last: { requested?: string; actual?: string; reason?: string } | undefined;
  let totalCalls = 0, totalChars = 0, turnCalls = 0, turnChars = 0, repeatedCalls = 0;
  return {
    beginTurn() { turnCalls = 0; turnChars = 0; },
    record(response: { evidence?: string; requested?: string; actual?: string; reason?: string }) {
      if (response.requested || response.actual) last = { requested: response.requested, actual: response.actual, reason: response.reason };
      const evidence = response.evidence ?? "";
      totalCalls++; turnCalls++;
      totalChars += evidence.length; turnChars += evidence.length;
      if (evidence && seen.has(evidence)) repeatedCalls++;
      if (evidence) seen.add(evidence);
    },
    snapshot() { return { totalCalls, totalChars, turnCalls, turnChars, repeatedCalls, ...(last ? { last } : {}) }; },
  };
}
