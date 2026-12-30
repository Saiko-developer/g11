<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Saved mock-exam answers are released only by the owner-scoped `mock_exam_papers` RPC after the server's timer or verified grading receipt, or for staff; direct paper-column reads are revoked to prevent bypasses.
- Grade 11 mock exams select the textbook interpretation quotation before AI generation and restore that same quotation during validation; this preserves exact verse and keeps the answer tied to the requested lines without extra AI calls.
- Backend is Lovable Cloud; app logic lives in SECURITY DEFINER SQL functions (quotas, top-ups, classrooms) called via RPC — keeps limits server-enforced.
- Daily limits reset on Myanmar time via `public.mm_today()` — keeps DB and admin views consistent.
- Sign-in is Google only via the Lovable auth module; admins come from `user_roles` plus the `is_main_admin` email allowlist in SQL.
- AuthGate owns the single root auth subscription, validates users before restoring internal destinations, and clears cached private data on sign-out — prevents stale sessions and unsafe OAuth redirects.
- New Google accounts create profiles and protected roles through the auth lifecycle trigger invoking `public.handle_new_user` — keeps account initialization server-owned.
- Payment settings SELECT access is limited to checkout configuration `id = 1` for authenticated customers and all rows for SQL-verified admins; this preserves credit purchases without exposing other configuration rows.
# Project Rules
- Lesson audio MP3s live in public/audio/unitN.mp3 (real files, committed) — asset pointers broke on remix/repo import because they are tied to the old project.
- AI /api/* routes call `requireUser` and wrap caller text with `untrusted()` (src/lib/api-guard.server.ts); the browser adds the bearer token to same-origin /api calls via `installApiAuthFetch` — stops anonymous paid AI use and prompt injection.
- Grade 11 units with teacher-provided DOCX transcriptions render as text from src/data/grade11/textbook/unitN.json (Grade11TextLesson); units without one fall back to scanned page images — text lessons like Grade 10, while keeping official textbook content.
- Reading-classroom progress, publication and daily-study storage must be applied through the migration runner, not review drafts; reads remain caller-scoped and completion saves use server-only RPCs — prevents unavailable classrooms and cross-account writes.

- Shared classroom narration has no daily clip-count quota (migration 0008). Keep approved canonical scripts, private cache reuse and unique per-hash generation claims; do not reintroduce 20-clip limits or next-day quota messages. Other account credit and daily study-plan rules are separate.
- Approved MP3 lesson audio is served by default; set AUDIO_MP3_PILOT_PLAYBACK="false" to fall back to the WAV cache — makes permanent MP3s the primary source without losing the kill switch.
- `/api/tutor-voice` answers a safe provider cooldown with 429 + Retry-After (`{state:"retryable"}`), keeping 503 for real failures (Grade 11 grammar cache "busy" likewise returns 429, retried by `withPreviewRetry`) — the preview reports any 503 as a crash, and the client polls the same signed job on 429.
- Classroom, tutor-voice, /api/tts and /api/transcribe requests (the last two via `withPreviewRetry` in src/lib/api-auth-fetch.ts) retry explicit pre-handler preview bridge failures a few times (tutor voice polls the same signed job); never replay writes or provider failures — recovers temporary preview interruptions without duplicating paid work.
- AI routes never answer a bad, empty or slow Gemini reply with 502/504: invalid/empty output 422, timeout 408, config/credential 424, busy 429; 503 only for real service outages — the preview reports any 502/503 as a crash. Teaching Setup tries the next model on these codes.
