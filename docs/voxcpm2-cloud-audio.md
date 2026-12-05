# VoxCPM2 Cloud API in Audio Manager

The provider uses the official [OpenBMB Space](https://huggingface.co/spaces/openbmb/VoxCPM-Demo) through the Gradio queue. The existing Gemini provider, Mac companion, and review and approval workflow are available alongside it.

1. Apply Drizzle migration `0031_voxcpm2_cloud_audio` through the project's migration runner.
2. Enable the provider through the server variable `AUDIO_VOXCPM2_CLOUD_ENABLED=true` or set the boolean `enabled` in `lesson_mp3_control.vox_cloud_settings` for row `id=1`. An explicit server variable value of `true` or `false` overrides the project setting. Set `HF_TOKEN` as a server secret if authenticated Hugging Face requests are needed.
3. Open **Admin → Audio Manager**, choose **VoxCPM2 Cloud API**, and save any changes under **VoxCPM2 Cloud voice settings**.
4. Queue a clip, process the selected unit's Cloud queue, and listen to the complete result before approving it. The worker reads the latest saved Teacher Setup revision when it claims the clip. Voice settings are saved with the job when it is queued.
5. Optionally use the existing worker secret with `POST /api/audio-worker?engine=voxcpm2_cloud` to process one job per scheduler request.

Each project runs one Cloud job at a time. The default limit is 12 generation submissions per Myanmar calendar day, including retries, and can be configured with `AUDIO_VOXCPM2_CLOUD_DAILY_REQUESTS` (1–100). For testing, `0` disables the cap while still recording requests. The numeric `dailyRequestLimit` in `lesson_mp3_control.vox_cloud_settings` for row `id=1` overrides the server variable and applies when an existing job is retried. Set it back to `12` to restore the original cap. This is a project-side cap. The Space has its own changing capacity and quota. Busy and rate-limit responses may be retried with backoff. Ambiguous network failures stop the job. **Resume** checks cached audio, while **Retry** can submit missing parts again.

Cloud jobs send the teaching script, voice instructions and selected reference to Hugging Face. The reference stays in the private lesson audio bucket between requests. Upload an authorized 1–50 second PCM WAV or MP3, up to 5 MB. Save with **Use the same reference across clips** to approve that recording for new Audio Manager generation.

The 0.80–1.20x setting stretches the waveform without intentionally shifting pitch. The 400–600 ms setting is a target applied at known sentence boundaries between chunks and to detected quiet gaps inside the rendered audio. The Space does not provide sentence timestamps, so pauses within a chunk can vary. Scripts are chunked under the provider's documented character limit, and intermediate audio is reused when a job is resumed. Existing approved MP3s remain active until a replacement is approved.

Audio Manager uses the approved recording for every new part and stops before generation if the recording is missing. The worker makes small pitch-preserving pace corrections for comparable speech, then applies a constant loudness adjustment to each part with peak headroom. An English–Burmese language switch cues a short pause within the same generation request. The model controls the exact timing. Resume can still recover previously stored audio.
