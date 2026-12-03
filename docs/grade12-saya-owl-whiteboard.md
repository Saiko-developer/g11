# Grade 12 Study with Saya Owl

Grade 12 classrooms use the same teaching block, MP3 buffering, playback controls and whiteboards as Grade 10. The unit and section address accepts all 72 combinations. The original Unit 1 course and homework remain accessible from the Unit 1 classroom.

A board entry is tied to the stable catalog clip and a SHA-256 digest of its exact saved narration. If the narration changes, its previous board entry cannot appear beside the new version. The classroom uses catalog order, including supplemental clips attached to an existing title, and opens after each included clip has matching support and approved audio. The student player uses the current approved audio versions. A different set of audio versions creates a new progress version and preserves previous records. Editing visual support alone preserves the progress version.

The board changes at narration clip boundaries using playback completion. A long approved clip has one board cue. Existing recordings have no authoritative timestamps for the individual rules or examples inside a clip.

## Coverage from the source snapshot

| Unit | Reading | Vocabulary | Grammar | Listening | Speaking | Writing |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 11 | 4 | 3 | 16 | 16 | 7 |
| 2 | 9 | 4 | 2 | 1* | 1* | 4 |
| 3 | 23 | 1 | 3 | Missing | Missing | 1 |
| 4 | Future | Future | 1 | Future | Future | Future |
| 5 | Future | Future | 1 | Future | Future | Future |
| 6 | Future | Future | 1 | Future | Future | Future |
| 7 | Future | Future | 2 | Future | Future | Future |
| 8 | Future | Future | 2 | Future | Future | Future |
| 9 | Future | Future | 1 | Future | Future | Future |
| 10 | Future | Future | 1 | Future | Future | Future |
| 11 | Future | Future | 2 | Future | Future | Future |
| 12 | Future | Future | 1 | Future | Future | Future |

Counts are authored supports for saved narration, including scripts still awaiting audio. Unit 1 Listening and Speaking use 16 reviewed draft clips each. The two Unit 2 entries marked * are instructions directing the student to self-study. They have support notes for review and need substantive instruction before the new classroom opens. There was no saved Unit 3 Listening or Speaking script in the inspected sources. Grade 12 Reading and all 12 Grammar sections had approved audio for the mapped clips present in the catalog snapshot. Actual student readiness still depends on the current matched catalog, support migration and approved MP3s.

## Teaching Setup

1. Select Grade 12, unit and skill. Save narration with the existing Teaching Setup controls. The existing Unit 1 script generator remains available for its existing sections. Later sections accept teacher-authored clips.
2. Open **Review whiteboard support** and reload saved narration after an edit. Write or edit the concise notes, examples, highlights and understanding check. **Approve support notes** saves them for the displayed narration. For a Unit 1 draft clip that has yet to be registered, use the existing **Prepare Audio** action first.
3. Use Audio Manager to generate or upload and approve the matching recordings. Support review sends no AI or TTS requests.
4. Open **Study with Saya Owl**. Sections still in preparation display a link to self-study. Completed classroom sections link to the existing textbook exercises. The existing original Listening recording is available inside prepared Listening lessons and pauses the teacher narration. Grade 12 Unit 1 retains its separate existing Homework and assessment workflow. Later units use their existing textbook exercises rather than a new auto-graded homework system.

Migration `0040_grade12_whiteboard_support.sql` adds a service-role-only support table and extends the existing progress RPC to accept the 72 Grade 12 board addresses. It does not rewrite existing lessons, versions, scripts, audio, or progress rows. Production application and publishing are separate operations.

## Grade 10 references

- `ReadingWhiteboard.tsx`, `GrammarWhiteboard.tsx`, `WritingWhiteboard.tsx`, `UnitClassroom.tsx`, `MethodClassroom.tsx`, `DailyClassroom.tsx`, `useClassroom.ts` and `class-audio-buffer.ts`
- `grade10-unit1-reading.json`, `grade10-unit1-teacher-script.json`, `grade10-unit1-board-notes.json`, `grade10-unit1-skills.json`, `apposition-rule-first.json` and `grammar-rule-foundations.json`
- `writing-board-notes.json`, `writing-teacher-narration.json`, `writing-teaching-profiles.json`, `grammar-board.ts`, `writing-board.ts`, `types.ts`, `unit-course.ts`, `teaching-method.ts`, `teaching-dialogue.ts`, `method-lessons.ts` and `writing-lessons.ts`
