# Grade 12 classroom preview recovery
- [x] Check preview logs and reproduce signed-in Grade 12 Unit 2 classroom requests.
- [x] Add bounded recovery only for explicit pre-handler audio bridge refusals, preserving cancellation and provider errors.
- [x] Passed 21 request/buffer tests; signed-in Grade 12 Unit 2 recovered from an injected bridge refusal, played real approved MP3s and saved on Pause; no publication.

# VoxCPM2 Tutor voice activation
- [x] Inspect the current provider interface and apply the existing missing Tutor voice migration through the runner.
- [ ] Enable Tutor voice without changing the existing voice profile or other audio settings.
- [ ] Verify real Tutor MP3 generation, cached replay, monitoring access and focused regression tests.
- [ ] Confirm the signed-in preview flow; do not publish the app.

# Grade 11 mock-exam repair
- [x] Prevent poem quotation and MCQ label formatting errors without weakening textbook validation.
- [x] Run 33 regression tests; preview build passes; no production deployment.
- [x] Preserve provider-unavailable failures as 503 instead of incorrectly returning 500.
- [ ] Verify a newly generated full paper in the signed-in preview — blocked: a temporary student reached generation but both configured AI paths failed with provider-unavailable; the owner's 2 daily exams are also used. No quotas changed.

# Uploaded-paper AI marking
- [x] Read uploaded PDF, Word and image question papers with student answer photos.
- [x] Add optional private marking guide and render question files in the exam room.
- [x] Protect draft generation against duplicates and show marking failures to teachers.
- [ ] Verify marking and student/teacher flows live — blocked: no account has signed in yet.

# Setup
- [x] Enable Google sign-up/sign-in, restore automatic profile creation, and test session restoration, admin redirects and sign-out.
- [ ] Verify first Google signup and profile/role creation live — blocked: no account has signed up yet.
- [ ] Admin first sign-in check — blocked: admin must sign in with Google once.
- [ ] Save KBZPay/WavePay details and prices — blocked: admin enters them on the Top-up page.

# Classroom availability
- [x] Install the missing reading-classroom schema without changing AI quotas or enabling paid narration.
- [x] Add regression coverage and verify Grade 10 and Grade 11 public classroom loading.
- [ ] Verify signed-in classroom progress live — blocked: requesting user has no matching auth account; sign in through preview.

# Study Plan availability
- [x] Apply missing daily-study storage and verify authenticated read access.
- [x] Add regression coverage for plan reads and enrollment saves (16 tests passed).
- [ ] Verify Study Plan live while signed in — blocked: requesting user has no matching auth account; sign in through preview.

# Daily classroom narration activation
- [x] Apply narration/credit migration 0005 through the runner; reconcile storage in 0006 and least-privilege grants in 0007.
- [x] Verify RLS, service-role-only mutation RPCs, private 8 MB storage and configured server providers without exposing secrets.
- [x] Match all four Day 1 English scripts to canonical textbook data; record Burmese narration as AI-assisted with sampled STT verification, not human teacher certification.
- [x] Generate 16 real Grade 10 Unit 1 Day 1 clips (5,822,880 bytes) within the 20-clip cap; decode every WAV and confirm repeat cache hits.
- [ ] Owner publication and bounded Ask Teacher activation — blocked: no auth account matches the requesting user; sign up/sign in with Google, listen to the clips and approve publication.
- [ ] Verify signed-in Start Class narration order, pause/repeat/question/reserve/refund/resume — blocked by the same owner authentication/approval requirement; live questions remain disabled.
- [x] No production deployment.
