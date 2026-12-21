# Saya Owl · Native Chalk pilot

**Isolated experiment, not a production rollout.** Grade 12 Unit 1 Grammar (can,
should, must, exercises A1–A10 and B) and Writing exercises A/B only. No Supabase
content queries or writes (hosted admin authentication uses existing auth and role checks), no existing approved script/audio/board replacement, no
student progress writes, no Lovable gateway or build credits. Existing student
routes are not mounted or changed.

## Test in Lovable preview

Sign in as an Academy admin and open Admin → Native Chalk Lab, or navigate to
`/admin?panel=nativeChalk`. Select Grade 12 Unit 1 Grammar or Writing. The hosted
API verifies the signed-in account and admin role before any provider call.
The hosted cache uses the configured cache directory or a temporary server directory;
cache survival is deployment-dependent. No approved lesson data is written.
Live provider tests remain pending with configured keys.

## Run locally

From the Academy checkout:

```sh
npm ci
npm run pilot:chalk
```

Open http://127.0.0.1:5187/prototype/native-chalk/. It binds to loopback only.
Choose Grammar or Writing, select a lesson, then Start lesson. Offline visual
preview plays a deliberately silent, hand-authored Chalk fixture and allows
seeking. This is not an AI generation or voice-quality measurement. Live mode
generates the selected textbook lesson and plays it through the native clock.
Click a visual element and ask a question to generate a contextual follow-up.
The follow-up itself is not cached persistently.

Configure server environment variables (do not prefix with VITE_ or put them in
the browser): existing Academy `QWEN_API_KEY` or `DASHSCOPE_API_KEY`,
`OPENROUTER_API_KEY`, `KILO_API_KEY`, or `GEMINI_API_KEY` (existing model
settings also apply). The pilot uses the Academy independent-provider resolver,
not Lovable. Gemini 4 Live is the first voice attempt (24–60 seconds, scaled to the
segment length plus one second for cleanup). The isolated player accepts the
Live API generationComplete event when the complete audio and exact transcript
pass the same validation as turnComplete; it need not wait for the server’s
real-time playback delay. VoxCPM2 Cloud is the fallback (110-second budget,
matching Audio Manager) and reports submission, queue or download failures, optionally with the existing `HF_TOKEN`.
Set `NATIVE_CHALK_VOX_ENABLED=false` to disable it; the global
`AUDIO_VOXCPM2_CLOUD_ENABLED=false` switch also disables it. The pilot uses the
existing default warm Burmese voice instruction without a custom reference or
production voice profile writes. Live narration is verified against the
requested transcript by the existing Gemini adapter; Vox audio is not verified
by transcript. Audio provider failures are visible; no silent browser TTS
substitution. Play without sound animates the same generated lesson with
estimated cue times; Retry voice resumes audio without regenerating the lesson.
Provider-specific diagnostics identify unavailable audio. Signed, owner-bound
voice tickets authorize exact narration across worker restarts when a server
signing key is configured. Provider quotas and charges still apply independently of Lovable.

## Architecture and safety

- Native Chalk upstream commit 32a75b6, MIT; uses the existing MIT-adapted
  Chalk schema, SVG renderer, original Chalk Player, voice transport, cue clock
  and upstream board layout/cue prompt rules. Burmese Unicode matching replaces
  upstream ASCII fallback; no coordinate-generating local planner. The offline
  fixtures are explicitly separate from live generation.
- AI SDK text streaming with portable JSON output (native Chalk schema and methodology); validates the
  final batch of 2–3 requested short segments before returning it. Audio is
  prepared and played segment by segment. The prototype purposely does not
  expose unvalidated partial segments or promise streaming playback while
  generation is still incomplete.
- Selected lesson source comes from Unit 1 authored grammar data, textbook
  grammar items and textbook writing tasks. Existing section examples and
  teaching prompt rules guide style. The pilot composes these with original
  Chalk visual rules, rather than replacing the existing Academy teaching
  prompt pipeline. No whole Reading passage or unrelated units in generation.
- Validation: native schema, Burmese cue exact match/order, unique IDs,
  current-board highlight targets, restricted visual primitives, limits and
  approximate bounds. It does not certify pedagogy, absence of answer leaks,
  pixel-perfect layouts or pronunciation. Human review is required.
- Content-addressed local disk cache (`.native-chalk-cache/` or
  `NATIVE_CHALK_CACHE_DIR`), atomic writes and same-process shared jobs.
  Cache versions include selected source, prompt and configured model IDs.
  Cache persists across restart if disk persists; not a distributed production
  cache. Audio has its own versioned cache. Follow-up question and clip context
  kept in process memory; private follow-up audio is not persisted.
- Reports real SDK usage if available, time to first streamed text,
  generation elapsed, cache status, and audio metadata duration and latency.
  Cache hit numbers describe the original generation, not new API usage.
  Position comes from the actual audio clock; intra-segment cue placement is
  proportional to character position, not forced word alignment.

## Validation

```sh
npx vitest run --config prototype/native-chalk/vitest.config.ts
npx vitest run src/lib/tutor/live-narration.server.test.ts
npx tsc -p prototype/native-chalk/tsconfig.json --noEmit
npx vite build --config prototype/native-chalk/vite.config.ts
```

At implementation time: 5 isolated tests and 3 existing narration tests
passed, type check and isolated client bundle passed. All 16 entries passed
fixture schema/cues (48 segments). Cache concurrent/replay checks passed.
The API served fixture requests locally and reported no configured AI keys.
No real provider tokens, real voice latency, Burmese speech quality, or live
audio synchronization were measured; browser executable was missing in this
environment, so rendered appearance and real browser transport remain unverified.
Before production work, run live examples with configured providers, record
actual measurements, visually review both sections and exercises for answer
leaks, and test browser pause, seek, segment transitions and follow-ups.

## Provider recovery

The pilot sends a compact speech-first beat contract: each beat carries its spoken Burmese-English text and corresponding drawing actions. The server compiles these into the original native Chalk narration and exact cue fields without generating local teaching content. It validates the resulting native clip. Legacy valid clip responses remain supported. It repairs full JSON fences, a closed reasoning prefix, literal JSON control characters, or trailing separators and safely normalizes drawing metadata: missing/duplicate IDs, exact spoken cues, explicit highlight aliases and cue order. Unlabelled strokes may share the preceding anchored item’s cue; diagnostics report these approximations. Ambiguous references, unknown drawing types, unanchored text, and truncated replies remain failures. An invalid native clip or malformed JSON gets one corrective generation attempt on the same provider only if enough of that provider’s original deadline remains. No rejected clip is published. It tries configured Qwen, configured Groq, the existing Academy Gemini teaching/whiteboard/default model settings and existing Gemini Flash alternatives, then OpenRouter and Kilo. Independent providers use the existing non-streaming chat-completion protocol. Groq requests JSON-object mode with ordinary JSON fallback if the mode is explicitly rejected. Flash Lite precedes the frequently timing-out 3.8 default; other configured preferred models retain priority. OpenRouter requests remain free-only. The aggregate generation budget remains 75 seconds, with individual deadlines and explicit budget-exhausted diagnostics. Provider failures are not replaced by a fake live lesson. Existing server-side keys are required; no Lovable gateway is used.
New lesson cache keys depend on source, teaching rules and visual contract, rather than the available provider roster. Existing validated cache entries from the previous stable source key and matching prior roster are reused without modification. Voice caching is unchanged.
