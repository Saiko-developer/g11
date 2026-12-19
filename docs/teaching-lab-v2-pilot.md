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
