# Focused Study with Saya Owl

The shared classroom now starts in a viewport-filling, Saya Owl-branded light drawing workspace. No permanent sidebar or chat panel is rendered above the lesson. Back pauses playback, reveals the surrounding lesson navigation, and restores background keyboard access. Daily study also returns to its plan while retaining progress. Guided checkpoints and completion screens remain accessible.

The player retains the existing MP3 engine, publication checks, approved narration and progress endpoints. It contains one compact control bar with seek, previous/next, mute/volume, repeat, captions, speed, manual mode and the existing voice popup. In native browser fullscreen, asking a question exits native fullscreen while keeping the focused web classroom open, allowing the contextual voice overlay and follow-up drawings to appear.

The visual surface uses the existing MIT Chalk geometry renderer, with original Saya Owl palette and handwriting-friendly fonts. The bundled Grade 10 Unit 1 grammar concepts now render as directed flows, shared referents and color-coded word roles; supported formula diagrams reflow vertically in portrait mode. Existing approved generated drawings are reused, and Grade 12 scene generation continues to require admin preview and approval. Existing historical board records and audio are not modified. Other lessons that have no reviewed visual drawing still use source-based fallback visuals; the entire catalog has not been regenerated.

Subtitles are exact narration excerpts selected proportionally by actual audio playback position (not measured word timestamps). No additional synthesis or student-triggered provider request is added.

Validation: focused test suite plus a local browser harness for responsive dimensions and playback/voice popup/back controls; harness uses a fixture engine and is not an authenticated live-provider test. Production build is required before release. No Lovable build credits.

## Context-aware drawing review

Grade 12 published classrooms have a visual director for each of the six
sections. It reads the exact approved recording script, curriculum topic and
bounded surrounding approved narration, and creates a section-specific Chalk
scene. It does not generate or modify narration or MP3s. New drawings must pass
cue ordering, target visibility, and board boundary checks before explicit admin
approval. Existing approved scenes and publication rules remain unchanged.

Select **Generate AI drawing**, inspect the proposed pages, then select
**Preview with lesson audio** to hear the existing approved recording and watch
its progressive drawing on the same player. The review stops at the end of the
clip without marking it complete. Approve or discard to restore the original
study position. Normal student playback remains unchanged.

Drawing timing uses the actual MP3 playback position. Where teacher-approved
reading timing marks exist, the renderer interpolates between those marks.
Otherwise the timing is an estimate based on unique phrases in the narration,
not measured word alignment. No extra TTS calls, schema migrations or Lovable
build credits are required. Previously approved drawings are not automatically
regenerated; admins can review new scenes clip by clip.

### Drawing generation diagnostics and repair

The Chalk generator uses an ordered catalog of exact, unique cue phrases from
the approved narration. AI providers return cue IDs, which are resolved to
the original text and validated locally. Complete JSON responses can be
repaired for formatting, numeric coordinates, optional null fields, reveal
ordering, and whole-page translation; no missing lesson content or timing is
invented. The existing drawing schema and quality checks still gate previews
and approval.

Generation tries Qwen, OpenRouter, Kilo, then direct Gemini, with at most one
request per configured provider and an overall 85-second request budget.
Whiteboard-specific model settings take precedence over teaching model
settings. OpenRouter and Kilo remain free-model-only; there is no Lovable
gateway fallback. The admin-only expandable diagnostics show configured and
returned model IDs, safe reasons for skipped/failed attempts, elapsed time,
HTTP status where available, and whether local repair succeeded. They never
include API keys, raw model responses or provider error bodies. No drawings
are published until explicitly approved.
