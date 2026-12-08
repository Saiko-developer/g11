/** Lightweight local speech gate: not speaker identification or a neural VAD. */
export const cleanMicConstraints: MediaTrackConstraints = {
  channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true,
};
export function createSpeechGate() {
  let noise = 0.006, consecutive = 0, heard = false, quietMs = 0;
  return {
    push(samples: Float32Array, ms: number, rate: number) {
      let energy = 0, crossings = 0, peak = 0;
      for (let i = 0; i < samples.length; i++) {
        const x = samples[i];
        energy += x * x; peak = Math.max(peak, Math.abs(x));
        if (i && (x >= 0) !== (samples[i - 1] >= 0)) crossings++;
      }
      const rms = Math.sqrt(energy / Math.max(1, samples.length));
      const hz = crossings * rate / Math.max(1, samples.length);
      // Reject very low-frequency rumble and high-frequency hiss. Do not gate individual
      // phonemes after speech starts; the caller preserves pauses and pre-roll.
      const candidate = rms >= Math.max(0.012, noise * 2.0) && hz >= 65 && hz <= 6500 && peak >= rms * 1.2;
      if (candidate) { consecutive += ms; quietMs = 0; }
      else { consecutive = Math.max(0, consecutive - ms * 2); quietMs += ms;
        if (!heard) noise = Math.max(0.002, Math.min(0.04, noise * 0.94 + Math.min(rms, noise * 2) * 0.06));
      }
      if (consecutive >= 240) heard = true;
      return { heard, candidate, quietMs, rms };
    },
  };
}
