# VoxCPM2 Cloud API in Audio Manager

The provider uses the official [OpenBMB Space](https://huggingface.co/spaces/openbmb/VoxCPM-Demo) through the Gradio queue. The existing Gemini provider, Mac companion, and review and approval workflow are available alongside it.

1. Apply Drizzle migration `0031_voxcpm2_cloud_audio` through the project's migration runner.
2. Enable the provider through the server variable `AUDIO_VOXCPM2_CLOUD_ENABLED=true` or set the boolean `enabled` in `lesson_mp3_control.vox_cloud_settings` for row `id=1`. An explicit server variable value of `true` or `false` overrides the project setting. Set `HF_TOKEN` as a server secret if authenticated Hugging Face requests are needed.
3. Open **Admin → Audio Manager**, choose **VoxCPM2 Cloud API**, and save any changes under **VoxCPM2 Cloud voice settings**.
4. Queue a clip, process the selected unit's Cloud queue, and listen to the complete result before approving it. The worker reads the latest saved Teacher Setup revision when it claims the clip. Voice settings are saved with the job when it is queued.
5. Optionally use the existing worker secret with `POST /api/audio-worker?engine=voxcpm2_cloud` to process one job per scheduler request.

## Unattended Audio Manager batches

Set the server environment variable `AUDIO_VOXCPM2_CLOUD_BACKGROUND=true` and configure a scheduler to send an authenticated POST to `https://<academy-host>/api/audio-worker?engine=voxcpm2_cloud` once per minute. Use the existing server-only `AUDIO_MP3_WORKER_SECRET` as the Bearer token, and allow the HTTP request to run for up to eight minutes. The database lease prevents concurrent generations, including when scheduler ticks overlap. No database migration is required. Leave the flag off if the scheduler is unavailable to keep on-page processing available.

In Audio Manager, choose **VoxCPM2 Cloud API**, select the unit and click **Process VoxCPM2 Cloud Queue**. The server saves that batch, so leaving the page does not pause it. From any admin device, choose another unit and use **Add to Shared Cloud Batch** to add its eligible queued clips. A clip already in the shared batch is included only once. **Stop after current clip** pauses the shared batch for all devices and keeps the remaining jobs queued. On return, use the process button to start again.

Definite provider-busy or rate-limit rejections are eligible for bounded retries and respect cooldowns. Long clips save finished parts and continue in a later worker pass. Interrupted requests get a saved-audio recovery pass. If the original submission may have been accepted and audio is still missing, the clip needs an explicit **Retry**. A terminal failure leaves the clip in **Failed** while other queued clips continue. Approved audio still requires manual approval of any replacement.

Each project runs one Cloud job at a time. The default limit is 12 generation submissions per Myanmar calendar day, including retries, and can be configured with `AUDIO_VOXCPM2_CLOUD_DAILY_REQUESTS` (1–100). For testing, `0` disables the cap while still recording requests. The numeric `dailyRequestLimit` in `lesson_mp3_control.vox_cloud_settings` for row `id=1` overrides the server variable and applies when an existing job is retried. Set it back to `12` to restore the original cap. This is a project-side cap. The Space has its own changing capacity and quota. Busy and rate-limit responses may be retried with backoff. Ambiguous network failures stop the job. **Resume** checks cached audio, while **Retry** can submit missing parts again.

Cloud jobs send the teaching script, voice instructions and selected reference to Hugging Face. The reference stays in the private lesson audio bucket between requests. Upload an authorized 1–50 second PCM WAV or MP3, up to 5 MB. Save with **Match voice within each clip** to keep the uploaded reference available while generating without the saved reference.

The 0.80–1.20x setting stretches the waveform without intentionally shifting pitch. The 400–600 ms setting is a target applied at known sentence boundaries between chunks and to detected quiet gaps inside the rendered audio. The Space does not provide sentence timestamps, so pauses within a chunk can vary. Scripts are chunked under the provider's documented character limit, and intermediate audio is reused when a job is resumed. Existing approved MP3s remain active until a replacement is approved.

For more consistent narration across clips, use the same saved reference voice. When a multi-part clip has no saved reference selected, the worker uses a short sample of its own generated speech to guide subsequent parts when possible. The worker also makes small pitch-preserving pace corrections between comparable parts before applying the speaking-speed setting.
