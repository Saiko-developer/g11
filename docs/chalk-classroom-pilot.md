# Study with Saya Owl — Chalk visual board pilot

## Scope

- Integrated the timing and progressive stroke concepts from Chalk (`NEER4J/ai-whiteboard-tutor`, upstream commit `32a75b6dc79474d61ba07acffd2e9301d9210439`, MIT). Attribution and full license: [third-party/chalk-MIT.txt](third-party/chalk-MIT.txt).
- Uses the existing shared UnitTeachingBlock player and local React/SVG rendering, not Chalk's Next.js application, TTS, AI Gateway, or new audio player. The original Saya Owl design and bilingual text layout remain intact.
- Grade 10 Unit 1 Grammar defaults to the visual board when compatible teaching points are available. Other units/grades with compatible approved support can opt in using **Visual board**. **Classic board** restores the existing view. Non-progressive reading cues and unsupported clips retain the classic renderer.
- Content comes from existing approved support, or the bundled Grade 10 Unit 1 apposition diagrams only when their canonical narration matches. Grade 12/exact-script support is restricted to narration-backed quotes and valid bilingual pairs. Writing guidance does not insert example answers.
- Approximate within-clip animation uses unique bilingual cue matches and the measured duration from the existing MP3. Reviewed progressive cue boundaries take precedence; absent/ambiguous cues remain static (not guessed). Playback, seeking, repeat and manual mode use the existing clock. Students can reveal all points when needed.
- Click a visible teaching point to open the existing classroom voice session with the selected text and current board. Playback pauses and resumes according to existing behavior; fullscreen exits through the existing player handler. No new AI provider or paid call is added to playback.
- No database migration, audio regeneration, saved-script rewrite, approval changes, or progress-version changes. The visual adapter runs locally and can use the same offline lesson data when available.

## Verify before production rollout

1. Open authenticated Grade 10 Unit 1 Grammar in a review deployment. Play approved recordings; test pause, scrub backwards, repeat, speed and manual mode. Verify the apposition example and student progress across reload.
2. Click a phrase during playback; test Burmese and English live questions and close/resume. Repeat with microphone denied and offline mode.
3. Compare rendering with existing teacher support across representative Grade 10–12 lessons. Review text and timing with a teacher; proportional character timing is an estimate, not word timestamps.
4. Confirm the visual board does not add unapproved content or publish missing sections. Verify audio hashes, clip IDs and progress versions remain unchanged.
5. Expand only after acceptance; full Chalk-style pen/highlighter, dynamic AI drawing tools, editable scene generation in Teacher Setup and explicit word-level timing are follow-up work. The current build reuses existing approved support without regenerating it.

Do not merge the review branch while baseline TypeScript and Grade 12/Daily Classroom tests remain unresolved or before the authenticated pilot is accepted.
