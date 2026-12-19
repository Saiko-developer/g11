# Grade 12 Unit 1 Intelligent Lesson Director

In Teacher Setup, select Grade 12 → Unit 1 → Reading, Grammar, or Writing, then open **Review whiteboard support**. In Reading, choose the published recording layout (split clips or original) as appropriate. This pilot only shows recordings with an exact approved audio/script match.

## Whiteboard only

1. Select an approved clip and **Regenerate Whiteboard Only**.
2. Generate a local draft (no provider quota). The original narration field is read-only.
3. Move the preview slider or load and play the approved MP3. The existing Chalk renderer uses actual playback position and interpolates time between available reviewed timing marks. Without those marks, narration-position timing is estimated, not word-level alignment.
4. Edit drawing actions/cues if needed, validate, and approve the visual revision. Reload the classroom. Approval appends a new record; it does not overwrite the old board, script or audio. The classroom progress version is unchanged.
5. **Load last approved revision** retrieves the matching reviewed revision.

Reading retains full English sentences, annotates the two Good Manners sample sentences, and pairs archived translation/explanation clips where the exact source is identifiable. Comprehension uses one teaching board per distinct question rather than pages for each translated phrase. Grammar uses reviewed rules and forms; Writing uses planning and brainstorming rather than completed answers. A guided overview may be returned when individual points cannot be safely matched. Inspect it before approving.

## Complete lesson

1. Choose **Generate Complete Lesson**. The independently configured Qwen, OpenRouter, Kilo and Gemini routing generates a joint narration and visual action plan with exact quoted cues. No Lovable AI build invocation is made. A missing provider, error or invalid draft does not change the current lesson.
2. Preview and edit, then validate and approve the staged lesson. This saves a separate reviewed revision. It is never selected for the current audio.
3. Copy the reviewed narration into the existing exact clip's script-editing workflow and generate the replacement VoxCPM2 recording using Audio Manager. Review and approve it separately; follow existing split Reading classroom review/publication requirements where applicable.
4. Only an exact matching subsequently approved audio/script revision can select the staged visuals. The original recordings, prior director records, and prior progress remain intact.

## Safety and limitations

- The pilot requires authenticated admin access. The server rechecks clip/hash/audio version before writing and independently validates the edited draft.
- The shared grade12_classroom_board_support service-role-only table stores append-only, namespaced version records. No migration needed, and no production data updates are part of deployment.
- Geometry, source sentence retention, unique cues, chronology, reading style and script constraints are validated. Human review is still required for pedagogy, factual accuracy and visual quality.
- Complete mode does not automatically synthesize audio, submit a paid provider job for audio, approve audio, or change classroom publication.
- No forced replacement or bulk rollout: approve individually for this pilot.
