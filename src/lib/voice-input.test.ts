import { describe, expect, it } from "vitest";
import { createSpeechGate } from "./voice-input";
const tone = (hz: number, amplitude: number) => Float32Array.from({length: 1600}, (_, i) => amplitude * Math.sin(2 * Math.PI * hz * i / 16000));
describe("local speech gate", () => {
  it("ignores silence and low rumble", () => {
    const gate = createSpeechGate();
    for (let i = 0; i < 10; i++) expect(gate.push(tone(20, 0.08), 100, 16000).heard).toBe(false);
  });
  it("does not accumulate isolated bursts", () => {
    const gate = createSpeechGate();
    for (let i = 0; i < 10; i++) {
      expect(gate.push(tone(300, 0.08), 100, 16000).heard).toBe(false);
      gate.push(tone(0, 0), 100, 16000);
    }
  });
  it("detects sustained voice-band energy and tracks quiet", () => {
    const gate = createSpeechGate();
    for (let i = 0; i < 2; i++) expect(gate.push(tone(300, 0.08), 100, 16000).heard).toBe(false);
    expect(gate.push(tone(300, 0.08), 100, 16000).heard).toBe(true);
    expect(gate.push(tone(0, 0), 100, 16000).quietMs).toBe(100);
  });
});
