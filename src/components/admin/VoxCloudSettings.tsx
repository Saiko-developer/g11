import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  VOX_CLOUD_DEFAULTS,
  VOX_CLOUD_LIMIT_BYTES,
} from "@/lib/permanent-audio/vox-cloud-settings";

export function VoxCloudSettings({
  saved,
  requestJson,
  onSaved,
}: {
  saved: typeof VOX_CLOUD_DEFAULTS;
  requestJson: (path: string, init?: RequestInit) => Promise<unknown>;
  onSaved: () => Promise<void>;
}) {
  const [profile, setProfile] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const save = async () => {
    setBusy(true);
    setMessage("");
    try {
      let reference = profile.reference;
      if (file) {
        if (file.size > VOX_CLOUD_LIMIT_BYTES) throw Error("Choose reference audio up to 5 MB.");
        const result = (await requestJson("/api/audio-manager?vox-reference=1", {
          method: "POST",
          body: file,
          headers: { "Content-Type": /\.wav$/i.test(file.name) ? "audio/wav" : "audio/mpeg" },
        })) as { id: string };
        reference = result.id;
      }
      const next = { ...profile, reference };
      await requestJson("/api/audio-manager", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save-vox-cloud-profile",
          confirmed: true,
          voxCloudProfile: next,
        }),
      });
      setProfile(next);
      setFile(null);
      setMessage("Settings saved for new VoxCPM2 Cloud jobs.");
      await onSaved();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "VoxCPM2 Cloud settings could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="w-full border-t pt-3">
      <summary className="cursor-pointer font-medium">VoxCPM2 Cloud voice settings</summary>
      <fieldset className="mt-3 grid gap-3" disabled={busy}>
        <label className="grid gap-1">
          Voice instructions
          <textarea
            className="rounded-md border bg-background p-2"
            rows={3}
            maxLength={400}
            value={profile.instruction}
            onChange={(e) => setProfile({ ...profile, instruction: e.target.value })}
          />
        </label>
        <div className="flex flex-wrap gap-4">
          <label className="grid gap-1">
            Speaking speed {profile.speed.toFixed(2)}x
            <input
              type="range"
              min={0.8}
              max={1.2}
              step={0.05}
              value={profile.speed}
              onChange={(e) => setProfile({ ...profile, speed: e.target.valueAsNumber })}
            />
          </label>
          <label className="grid gap-1">
            Sentence pause target {profile.pauseMs} ms
            <input
              type="range"
              min={400}
              max={600}
              step={25}
              value={profile.pauseMs}
              onChange={(e) => setProfile({ ...profile, pauseMs: e.target.valueAsNumber })}
            />
          </label>
        </div>
        <label className="grid gap-1">
          Reference voice
          <select
            className="w-fit rounded-md border bg-background p-2"
            value={profile.referenceEnabled ? "saved" : "none"}
            onChange={(e) =>
              setProfile({ ...profile, referenceEnabled: e.target.value === "saved" })
            }
          >
            <option value="none">Match voice within each clip</option>
            <option value="saved" disabled={!profile.reference && !file}>
              Use the same reference across clips
            </option>
          </select>
        </label>
        <label className="grid gap-1">
          Upload reference MP3 or PCM WAV (1–50 seconds, up to 5 MB)
          <input
            type="file"
            accept=".wav,.mp3,audio/wav,audio/mpeg"
            onChange={(e) => {
              const selected = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (selected) {
                setFile(selected);
                setProfile({ ...profile, referenceEnabled: true });
              }
            }}
          />
        </label>
        {file && <p className="break-all">{file.name}</p>}
        <p className="text-muted-foreground">
          A saved reference helps match the voice across clips. Otherwise, longer clips use their
          own generated speech as a guide. Use reference audio you have permission to send to
          Hugging Face.
        </p>
        <Button
          className="w-fit"
          size="sm"
          disabled={!profile.instruction.trim()}
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Save voice settings"}
        </Button>
        {message && <p role="status">{message}</p>}
      </fieldset>
    </details>
  );
}
