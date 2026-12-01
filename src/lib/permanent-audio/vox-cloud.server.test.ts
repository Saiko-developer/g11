import { afterEach, expect, it, vi } from "vitest";
import { generateVoxCloudAudio, uploadVoxReference } from "./vox-cloud-api.server";
import { decodeVoxAudio, encodeVoxAudio, pitchPreservingSpeed } from "./vox-cloud-audio.server";
import { prepareVoxCloudScript, voxCloudScriptParts } from "./vox-cloud-script";
import { inspectMp3 } from "./inspect-mp3";
import { syntheticWav } from "./test-wav";

const base = "https://openbmb-voxcpm-demo.hf.space/gradio_api";
const audioPath = "/file=/tmp/gradio/test/output.mp3";
const sample = "မင်္ဂလာပါ။ [Subject] နဲ့ (V-ing) ကို ရှင်းပြပါမယ်။ V1/V2/V3။";
const signal = () => new AbortController().signal;
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it("uses all eight Gradio arguments, secure server auth and same-Space audio download", async () => {
  vi.stubEnv("HF_TOKEN", "test-token");
  const fetcher = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json(["/tmp/gradio/test/reference.wav"]))
    .mockResolvedValueOnce(Response.json({ event_id: "queue_123" }))
    .mockResolvedValueOnce(
      new Response(
        `event: heartbeat\r\ndata: null\r\n\r\nevent: complete\r\ndata: [{"url":"${base + audioPath}"}]\r\n\r\n`,
      ),
    )
    .mockResolvedValueOnce(new Response("audio"));
  const ref = await uploadVoxReference(Uint8Array.of(1), "wav", signal());
  const output = await generateVoxCloudAudio(sample, "Teacher voice", ref, signal());
  expect(new TextDecoder().decode(output)).toBe("audio");
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    base + "/upload",
    base + "/call/v2/generate",
    base + "/call/generate/queue_123",
    base + audioPath,
  ]);
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({
    text_input: sample,
    control_instruction: "Teacher voice",
    reference_wav_path_input: ref,
    use_prompt_text: false,
    prompt_text_input: "",
    cfg_value_input: 2.0,
    do_normalize: false,
    denoise: false,
  });
  expect(
    fetcher.mock.calls.every(
      ([, options]) =>
        options?.redirect === "error" &&
        new Headers(options.headers).get("Authorization") === "Bearer test-token",
    ),
  ).toBe(true);
});

it("rejects an unexpected audio origin and distinguishes explicit busy from ambiguous transport failures", async () => {
  const mocked = vi.spyOn(globalThis, "fetch");
  mocked.mockResolvedValueOnce(
    new Response(null, { status: 429, headers: { "Retry-After": "45" } }),
  );
  await expect(generateVoxCloudAudio(sample, "Voice", null, signal())).rejects.toMatchObject({
    retryable: true,
    backoff: 45,
  });
  mocked
    .mockResolvedValueOnce(Response.json({ event_id: "ticket" }))
    .mockResolvedValueOnce(
      new Response('event: error\ndata: {"error":"The backend is busy."}\n\n'),
    );
  await expect(generateVoxCloudAudio(sample, "Voice", null, signal())).rejects.toMatchObject({
    retryable: true,
  });
  mocked
    .mockResolvedValueOnce(Response.json({ event_id: "ticket" }))
    .mockResolvedValueOnce(
      new Response('event: complete\ndata: [{"url":"https://unrelated.example/audio.mp3"}]\n\n'),
    );
  await expect(generateVoxCloudAudio(sample, "Voice", null, signal())).rejects.toThrow(
    /unexpected audio location/,
  );
  mocked
    .mockResolvedValueOnce(Response.json({ event_id: "ticket" }))
    .mockRejectedValueOnce(new Error("network failure"));
  await expect(generateVoxCloudAudio(sample, "Voice", null, signal())).rejects.toThrow(
    "network failure",
  );
  expect(mocked.mock.calls.length).toBe(7);
});

it("preserves spoken labels and Burmese punctuation, and chunks long text without dropping words", () => {
  const prepared = prepareVoxCloudScript(sample + " {Predicate} is/are။");
  expect(prepared).toContain("Subject နဲ့ Verb plus I N G");
  expect(prepared).toContain("Verb Form One, Verb Form Two, and Verb Form Three။");
  expect(prepared).toContain("Predicate is or are။");
  expect(prepared).not.toMatch(/[()[\]{}]/);
  const long = Array(35).fill(sample).join(" ");
  const parts = voxCloudScriptParts(long);
  expect(parts.length).toBeGreaterThan(2);
  expect(parts.every((part) => part.text.length <= 680)).toBe(true);
  expect(parts.map((part) => part.text).join(" ")).toBe(prepareVoxCloudScript(long));
});

it("preserves tone frequency when changing speed and inserts the selected gap in a playable MP3", () => {
  const source = decodeVoxAudio(syntheticWav());
  const countCrossings = (pcm: Int16Array) =>
    pcm.reduce((count, value, i) => count + Number(value >= 0 && pcm[i - 1] < 0), 0);
  expect(pitchPreservingSpeed(source.pcm, source.rate, 1)).toBe(source.pcm);
  for (const speed of [0.8, 1.2]) {
    const adjusted = pitchPreservingSpeed(source.pcm, source.rate, speed);
    expect(adjusted.length).toBe(Math.round(source.pcm.length / speed));
    expect(Math.abs(countCrossings(adjusted) / (adjusted.length / source.rate) - 440)).toBeLessThan(
      8,
    );
  }
  const out = encodeVoxAudio(
    [
      { samples: source.pcm, sentenceEnd: true },
      { samples: source.pcm, sentenceEnd: true },
    ],
    source.rate,
    500,
  );
  expect(inspectMp3(out).duration).toBeGreaterThan(2.49);
  expect(inspectMp3(out).duration).toBeLessThan(2.65);
});
