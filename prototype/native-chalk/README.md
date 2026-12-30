# Saya Owl · Native Chalk pilot

**Limited Grade 12 pilot with approved student replay.** Grade 12 Unit 1 Grammar (can,
should, must, exercises A1–A10 and B) and Writing exercises A/B only. Hosted durable cache is separate from existing approved script/audio/board data;
no regular student progress writes, no Lovable gateway or build credits. Only
approved pilot lessons are offered to students in the existing classroom.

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

Configure server environment variables (do not prefix secrets with VITE_): existing
Academy independent text-provider keys, `GEMINI_API_KEY`, plus
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for hosted durable caching.
Gemini 4 Live is the only voice model. It uses the verified single-use audio
turn adapter, with a 24–60 second length-aware budget and early
`generationComplete` handling. No project narration, approved MP3, or VoxCPM2
is imported or used by the live pilot. Voice failure does not substitute
browser TTS; Play without sound and Retry voice remain available.

**Deployment prerequisite:** apply `drizzle/migrations/0058_native_chalk_cache.sql`
through the Academy migration runner on the correct database. The new table
and service-only RPCs do not touch any existing content or progress. Hosted
generation fails closed if durable storage is unavailable; local-only runs
retain disk caching and cannot publish.

**Admin workflow:** select a textbook item and Live AI lesson, play the entire
lesson with voice, review its pedagogy/board, then Approve lesson. All segments
must have a verified stored Gemini WAV before approval. Approved shared lesson
mode reads the published payload and audio without invoking a model. The existing classroom provides a limited Unit 1 Grammar/Writing switch; the authenticated
published/published-voice API actions are read-only and return only approved
current-version textbook data. Private contextual typed follow-ups remain
unpublished and are not written to the shared cache.

## Architecture and safety

- Native Chalk upstream commit 32a75b6, MIT; uses the existing MIT-adapted
  Chalk schema, SVG renderer, original Chalk Player, voice transport, cue clock
  and upstream board layout/cue prompt rules. Burmese Unicode matching replaces
  upstream ASCII fallback; no coordinate-generating local planner. The offline
  fixtures are explicitly separate from live generation.
- AI SDK text streaming with portable JSON output (native Chalk schema and methodology); validates the
  final batch of 3–5 requested short segments before returning it. Audio is
  prepared and played segment by segment. The prototype purposely does not
  expose unvalidated partial segments or promise streaming playback while
  generation is still incomplete.
- Selected lesson source comes from Unit 1 authored grammar data, textbook
  grammar items and textbook writing tasks. Textbook data and fresh pedagogical rules guide style; no saved teaching scripts, MP3s or classroom draft data are passed to the model. The pilot composes these with original
  Chalk visual rules, rather than replacing the existing Academy teaching
  prompt pipeline. No whole Reading passage or unrelated units in generation.
- Validation: native schema, Burmese cue exact match/order, unique IDs,
  current-board highlight targets, restricted visual primitives, limits and
  approximate bounds. It does not certify pedagogy, absence of answer leaks,
  pixel-perfect layouts or pronunciation. Human review is required.
- Hosted content-addressed Supabase cache records an immutable JSON lesson
  payload and each verified WAV in separate bounded rows (base64 audio,
  not existing approved MP3 storage). Atomic lease claims prevent competing
  workers from generating the same hash. Busy requests poll the same key;
  stale claims expire after three minutes. Only a real admin can approve a
  full lesson, and read-only student playback cannot generate or publish.
  Local development keeps a separate disk cache. No previous script-based
  cache keys are read by this new version; old cached files remain unchanged.
  Private follow-up context is process-local, with signed narration tickets.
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
New lesson cache keys depend on source, teaching rules and visual contract, rather than the available provider roster. The new version intentionally does not reuse previous script-based lessons or old voice caches. Previously approved Academy content is not modified.

## Teaching-depth upgrade

Full lessons use a section-specific teaching method and must contain four to six
segments, substantive Burmese explanation, and (for modal concept lessons) every
selected textbook example in speech or board text. This is a mechanical coverage
check, not proof of teaching quality. Exercises still require human review for
answer leaks. The existing six-segment publication limit remains unchanged.
The first verified WAV starts preparing immediately after the lesson is loaded,
before Play; the player reuses the same in-flight audio and prepares following
segments during playback. This is **buffered Gemini Live text-to-audio**, not
unverified PCM streaming or real-time speech-to-speech. The new lesson key
invalidates short drafts; previous approved pilot lessons remain playable until
the replacement is approved. Existing voice cache keys and migration 0058 are
unchanged. The student replay integration described below is approval-gated.

## Study with Saya Owl integration

Grade 12 Unit 1 Grammar and Writing now offer an **Interactive Saya Owl ·
Gemini Live** switch inside the existing classroom. Reading, other units,
the regular approved MP3 classroom and its progress are unchanged. The new
player loads only the read-only published revision and its verified Gemini
audio, with prewarming, progressive drawing, pause, seek and playback speed.
If the selected lesson is not approved or the cache is unavailable, students
can return to the regular lesson. Student playback never creates shared AI
content, publishes drafts or records regular classroom completion.

The existing Ask Saya Owl popup is reused for speech-to-speech follow-ups.
It receives the selected textbook task, current visible drawing and stopped
narration position; the lesson pauses while the popup is active, displays any
follow-up drawing returned by its existing tool, and resumes if it was playing
when the conversation closes. No second voice model or new mic UI is used.

Admin Native Chalk Lab includes **Prepare all teacher audio** to prepare and
verify every segment without requiring playback. Review the entire lesson and
approve it explicitly after checking the explanation and voice. Cached audio
and in-flight preparation are reused; no new models are called on published
replay. First-time lesson generation still validates the entire clip before
playback and verifies complete audio segments; this is not unverified PCM
streaming. Cue placement inside segments is proportional to spoken character
position, not word-aligned timestamps. Real provider quality, latency, and
deployed database readiness need live validation before expanding beyond Unit 1.

## Native Chalk V2 — resumable concept steps (current)

The current live generation path no longer asks a provider for a complete
coordinate-heavy clip. It uses the selected Unit 1 textbook item to plan four
to six concept-sized teaching steps (including every supplied modal example).
Each independent provider authors one step in a compact JSON beat format with
`say`, optional `show`, `mark` and `arrow`. The server deterministically lays
out the provider-authored text, generates IDs, and uses exact spoken beat cues.
It does not invent teaching content, repair truncated responses, or publish
partial drafts. One board represents a concept, not every spoken beat. Exact
modal examples must appear in both narration and the visual; the existing
full-lesson coverage validator still runs. Writing/assigned exercise answers
are guarded by prompts and human review, not mechanically certified.

The request uses a smaller 2200-token output budget and JSON mode where
supported. Safe envelope repairs (closed fences, trailing separators and
unambiguous aliases) do not rewrite meaning. A malformed completion can have
one corrective attempt in the same provider's time slot. A 429 or timeout is
not immediately retried. The 68-second per-step provider budget reserves
time for later providers; previous observed success latency adapts the
slot, and previously time-starved providers move earlier on subsequent
attempts. Process-local provider cooldowns respect Retry-After up to two
minutes, not a global cross-instance quota or guaranteed provider availability.

Each POST generates at most one new step. The server returns explicit HTTP
202 progress; the existing Start lesson button continues it automatically for
up to ten minutes. If the request fails, changes lesson, or runs out of time,
Start lesson again resumes from the first missing step. Individual validated
steps use namespaced content-addressed lesson keys in the existing
`native_chalk_cache` table and its atomic lease RPC, so no additional migration
is required beyond 0058. Partial steps cannot be approved or exposed to
students. The final immutable lesson is assembled only after all steps exist.
Older approved revisions and exact Gemini voice keys are preserved, including
pinned student audio. No database data is deleted and no previously approved
lesson is regenerated during student playback. The old V1 generation helpers
remain for regression testing and exact revision-key compatibility.

The admin can prepare the same verified Gemini 4 Live WAVs after the complete
draft loads. This is resumable lesson generation, not direct PCM streaming.
The existing student classroom, publishing requirements, and other grades
remain unchanged. Actual provider response quality, rate limits, latency and
the production Supabase installation must still be checked with real keys.
