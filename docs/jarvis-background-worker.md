# JARVIS background execution

Disabled by default. Apply `drizzle/migrations/0055_jarvis_background.sql` to the active Lovable Cloud database after backing up and verifying the schema. Do not use an unrelated Supabase project.

Configure server-only secrets:
- `JARVIS_WORKER_SECRET`: randomly generated, at least 32 characters.
- `JARVIS_BACKGROUND_ENABLED=true`: enable only after migration and scheduler setup.

Configure a trusted scheduler to POST to the deployed origin's `/api/audio-worker?engine=jarvis` with Authorization: Bearer <JARVIS_WORKER_SECRET>. Keep the secret in scheduler secret storage, not URL or source control. Allow a request timeout of at least 150 seconds; invoke approximately every 2 minutes. Each invocation processes at most five authorized clips. No scheduler is provisioned by this change.

An administrator chooses Approve background on a proposal. The authorization reserves at most the requested number of clip attempts (or current missing catalog count), expires after 24 hours, and never publishes drafts. An interrupted or failed batch may consume reserved capacity without saving all clips; fresh approval is required to increase the budget. Pause prevents subsequent batch claims, not already claimed work. Expired running leases need manual reconciliation; the worker does not silently repeat reserved attempts. Mission history is persistent; full voice transcript memory is not stored.

Verify in staging: authorize three clips, close browser, invoke scheduler, check saved drafts <= 3 and remaining authorization = 0. Verify unauthorized calls return 401, disabled worker returns 503, suspended owner cannot run, pause blocks another claim, concurrent calls cannot double-claim, and existing manual missions still operate without migration. Check production logs for provider failures; never expose secrets.
