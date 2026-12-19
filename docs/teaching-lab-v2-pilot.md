# Teaching Lab V2 pilot (Grade 12 Unit 1)

Status: review only. Do not merge or roll out until authenticated real-audio and Live voice validation passes.

## Approach
The standalone Teaching Lab V2 visual-first approach is adapted to the Academy's existing Chalk renderer, drawing tools, approved narration/audio clock, and classroom Gemini Live session. No standalone mock audio, website UI, or provider configuration is imported.
- Active admin only, disabled by default, Grade 12 Unit 1 published-board Reading, Grammar, Writing.
- In the existing classroom select **Try Teaching Lab pilot**. The switch is local and does not approve or persist data.
- Reading: exact textbook phrase anchors and Burmese meaning, plus manual full paragraph reference by sentence and language. Resuming playback returns to synced visuals. Grammar-only Reading clips may use reviewed formula/example reasoning.
- Grammar: reviewed examples, roles, and relationships anchored to spoken terms. Unmatched formula terms are not fabricated.
- Writing: interview-letter brainstorming branches from spoken topic terms, with student idea blanks, not a finished response.
- No safe plan (missing support, exact narration mismatch, unknown cues, unsafe geometry): use the existing board.
- Follow-up: existing Gemini Live screen/selection and exact narration, paused clip and estimated playback position; section-specific prompts. Invalid optional provider drawings fall back to valid short teaching steps, not invented content.
- Existing audio/progress versions, catalog IDs, approved board storage, migration history and tables are untouched.

## Verification
- Focused Chalk planner, director, provider, review, timeline and voice tests: 38 passing; admin preview component tests: 2 passing. The classroom baseline suite has 5 failing tests in both the original and modified checkout (1 passes), not counted as pilot passes.
- Production build passes; TypeScript reports 14 identical pre-existing errors (baseline and pilot), no new pilot errors.
- Standalone demo fixture MP3 decodes successfully (9.54 s). This is not approved Academy audio, and decoding is not synchronized browser playback. Headless Chromium executable unavailable, cloud browser cannot reach local server. Component clock simulation tests cover reveal and rewind.
- Read-only connected Supabase project audit: Unit 1 Reading 136 clips / 0 approved version pointers, Grammar 3 / 0, Writing 16 / 0. This environment has no linked production recording to test; this is not a claim that other environments have no audio. No data writes or paid generation requests.
- Real Gemini Live audio/tool responses not verified in this session. No speech-provider keys, voice profile, or Lovable build credits changed/used.
- Intra-clip timestamps are estimates using existing cue clock/reviewed timing ranges, not word-level alignment. Coverage is deliberately narrow; script variants and grammar terms without anchors fall back. The prototype's visual approach is not a replacement for the teacher-approved content.

## Release gate
1. Confirm correct staging database and existing approved version pointers; use existing MP3s, do not regenerate.
2. Sign in as admin in staging. Open Study with Saya Owl > Grade 12 > Unit 1 > Reading, Grammar or Writing. Select pilot, play and seek the existing approved audio, check phrase/role/brainstorm reveals. Compare old board via toggle. Check pause/rewind/resume and mobile layout.
3. Ask about a currently displayed teaching point in Burmese and English. Validate actual Gemini Live audio, visual tool, correction, and resume at the same audio position. Exercise unavailable-provider and malformed-drawing cases.
4. Verify existing approved hashes/audio version IDs and student progress before/after. Student accounts must see the existing board only. Resolve baseline failures and review cue coverage/word alignment before wider release.

## PR #106 follow-up: local coverage and audio metadata
- The earlier matcher ignored comprehension narration that uses spoken Burmese question numbers instead of reading the English questions. The local planner now maps explicit numbers to the reviewed exercise title and bundled textbook question, with meaning/context/evidence or answer-building guidance (no answer key). All 24 archived Reading recordings' scripts are covered in the fixture test, including every A/B/C question (7/7/10).
- Grammar now has reviewed stage/focus and curated modal-rule layouts; Writing recognizes more interview-letter guidance and offers an explicitly labelled generic scaffold if exact section terms cannot be matched. A scaffold is not an AI-generated illustration or an inferred translation. The existing approved drawing is still available by switching off the admin pilot; mismatched narration or absent reviewed support cannot silently override it.
- Local preview is automatic and independent of provider keys. “Enhance with AI (optional)” retains the local preview on provider failure; only explicitly approved AI drawings use the existing approval path.
- Qwen/DashScope, OpenRouter and Kilo now share the server credential/endpoint resolver with teaching-script generation; the Chalk model override remains independent. Missing keys report the expected environment variable names, with no secret disclosure or Lovable gateway fallback. Remote credentials, availability and actual Gemini Live responses have not been verified.
- Unit 1 pilot audio duration is returned from the exact approved recording version, with browser media metadata taking precedence once available. Seek remains disabled until the actual audio is loaded. Applying metadata once prevents a later duration-change event from resetting the playhead. No audio file, progress version or DB record was changed.
- Validation: 59 focused tests passed including archived content, actual clip 22 component and failed optional provider, geometry, reveal/rewind, duration display, cached metadata race and progress review. A broader run reproduced 21 known baseline failures across three suites (5 classroom, 3 board setup, 13 teaching generation); none newly introduced. Production build passed; 14 pre-existing TypeScript errors remain. Actual deployed MP3/Gemini Live playback and browser layout still require user preview; archive/test fixtures are not a live provider test.
