# Focused Study with Saya Owl

The shared classroom now starts in a viewport-filling, Saya Owl-branded light drawing workspace. No permanent sidebar or chat panel is rendered above the lesson. Back pauses playback, reveals the surrounding lesson navigation, and restores background keyboard access. Daily study also returns to its plan while retaining progress. Guided checkpoints and completion screens remain accessible.

The player retains the existing MP3 engine, publication checks, approved narration and progress endpoints. It contains one compact control bar with seek, previous/next, mute/volume, repeat, captions, speed, manual mode and the existing voice popup. In native browser fullscreen, asking a question exits native fullscreen while keeping the focused web classroom open, allowing the contextual voice overlay and follow-up drawings to appear.

The visual surface uses the existing MIT Chalk geometry renderer, with original Saya Owl palette and handwriting-friendly fonts. The bundled Grade 10 Unit 1 grammar concepts now render as directed flows, shared referents and color-coded word roles; supported formula diagrams reflow vertically in portrait mode. Existing approved generated drawings are reused, and Grade 12 scene generation continues to require admin preview and approval. Existing historical board records and audio are not modified. Other lessons that have no reviewed visual drawing still use source-based fallback visuals; the entire catalog has not been regenerated.

Subtitles are exact narration excerpts selected proportionally by actual audio playback position (not measured word timestamps). No additional synthesis or student-triggered provider request is added.

Validation: focused test suite plus a local browser harness for responsive dimensions and playback/voice popup/back controls; harness uses a fixture engine and is not an authenticated live-provider test. Production build is required before release. No Lovable build credits.
