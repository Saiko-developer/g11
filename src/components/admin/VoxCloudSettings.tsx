import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  VOX_MASTER_DEFAULTS,
  VOX_MASTER_VERSION,
  VOX_CLOUD_LIMIT_BYTES,
} from "@/lib/permanent-audio/vox-cloud-settings";

type Metrics = {
  duration: number;
  activeSeconds: number;
  activeDbfs: number;
  peakDbfs: number;
  medianPitchHz: number | null;
};
type VoicePreview = {
  sample: string;
  cloningMode: "reference" | "ultimate";
  generationMs: number;
  targetActiveSeconds: number;
  raw: Metrics;
  adjusted: Metrics;
  reference: Metrics;
  flags: string[];
  audio: string;
};

export function VoxCloudSettings({
  saved,
  requestJson,
  onSaved,
}: {
  saved: typeof VOX_MASTER_DEFAULTS;
  requestJson: (path: string, init?: RequestInit) => Promise<unknown>;
  onSaved: () => Promise<void>;
}) {
  const [profile, setProfile] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [sample, setSample] = useState("short");
  const [previews, setPreviews] = useState<VoicePreview[]>([]);
  const [recording, setRecording] = useState("");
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
      const next = { ...profile, reference, referenceEnabled: true };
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
      setRecording("");
      setPreviews([]);
      setMessage("Master voice approved for Audio Manager and Tutor.");
      await onSaved();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "VoxCPM2 Cloud settings could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  };

  const preview = async (cloningMode?: "reference" | "ultimate") => {
    setBusy(true);
    setMessage("");
    try {
      if (!cloningMode) {
        const result = (await requestJson("/api/audio-manager?vox-reference=master")) as {
          data: string;
          format: "wav" | "mp3";
        };
        setRecording(
          `data:audio/${result.format === "wav" ? "wav" : "mpeg"};base64,${result.data}`,
        );
      } else {
        const result = (await requestJson("/api/audio-manager", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "preview-vox-cloud-profile",
            confirmed: true,
            voxMasterPreview: { sample, cloningMode },
          }),
        })) as VoicePreview;
        setPreviews((current) => [...current.slice(-15), result]);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not preview the master voice.");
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
        <p className="text-sm text-muted-foreground">
          {saved.referenceEnabled && saved.reference
            ? `Locked master profile · ${VOX_MASTER_VERSION} · ${saved.reference.slice(0, 12)}`
            : "Approve a master recording before generating new audio."}
        </p>
        <label className="grid gap-1">
          Exact transcript of the master recording
          <textarea
            className="rounded-md border bg-background p-2"
            rows={2}
            maxLength={1200}
            value={profile.referenceTranscript}
            onChange={(e) => setProfile({ ...profile, referenceTranscript: e.target.value })}
          />
        </label>
        <label className="grid gap-1">
          Cloning mode for new audio
          <select
            className="w-fit rounded-md border bg-background p-2"
            value={profile.cloningMode}
            onChange={(e) =>
              setProfile({
                ...profile,
                cloningMode: e.target.value === "ultimate" ? "ultimate" : "reference",
              })
            }
          >
            <option value="reference">Reference with voice instructions</option>
            <option value="ultimate">Ultimate Cloning with exact transcript</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-4">
          <label className="grid gap-1">
            Burmese pace · letter groups per active second
            <input
              type="number"
              min="2"
              max="10"
              step="0.1"
              value={Number.isFinite(profile.burmesePace) ? profile.burmesePace : ""}
              onChange={(e) => setProfile({ ...profile, burmesePace: e.target.valueAsNumber })}
            />
          </label>
          <label className="grid gap-1">
            English pace · words per active second
            <input
              type="number"
              min="1"
              max="5"
              step="0.1"
              value={Number.isFinite(profile.englishPace) ? profile.englishPace : ""}
              onChange={(e) => setProfile({ ...profile, englishPace: e.target.valueAsNumber })}
            />
          </label>
        </div>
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
                setProfile({ ...profile, referenceTranscript: "", cloningMode: "reference" });
              }
            }}
          />
        </label>
        {file && <p className="break-all">{file.name}</p>}
        <p className="text-muted-foreground">
          Approve the recording and pace for Audio Manager and Tutor. Use a recording you have
          permission to send to Hugging Face. The provider uses the transcript in Ultimate Cloning
          and the voice instruction in Reference mode.
        </p>
        <Button
          className="w-fit"
          size="sm"
          disabled={
            !(
              profile.burmesePace >= 2 &&
              profile.burmesePace <= 10 &&
              profile.englishPace >= 1 &&
              profile.englishPace <= 5
            ) ||
            !profile.instruction.trim() ||
            (!file && !profile.reference) ||
            (profile.cloningMode === "ultimate" && !profile.referenceTranscript.trim())
          }
          onClick={() => void save()}
        >
          Approve master profile
        </Button>
        {saved.referenceEnabled && saved.reference && (
          <div className="space-y-3 border-t pt-3">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => void preview()}>
                Listen to approved reference
              </Button>
              <select
                aria-label="Voice test sample"
                className="rounded-md border bg-background px-2"
                value={sample}
                onChange={(e) => setSample(e.target.value)}
              >
                <option value="short">Short Burmese</option>
                <option value="long">Long Burmese</option>
                <option value="english">English</option>
                <option value="mixed">Mixed Burmese and English</option>
              </select>
              <Button variant="outline" size="sm" onClick={() => void preview("reference")}>
                Test Reference mode
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!saved.referenceTranscript.trim()}
                onClick={() => void preview("ultimate")}
              >
                Test Ultimate Cloning
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Each test uses one Cloud request and the approved recording. Save the exact transcript
              to enable the Ultimate test. Acoustic flags are for listening review.
            </p>
            {recording && <audio controls src={recording} aria-label="Approved master reference" />}
            {previews.map((result, index) => (
              <div key={index} className="space-y-1 rounded-md border p-2 text-sm">
                <p>
                  {result.sample} · {result.cloningMode} · {(result.generationMs / 1000).toFixed(1)}{" "}
                  s generation
                </p>
                <audio
                  controls
                  src={`data:audio/mpeg;base64,${result.audio}`}
                  aria-label={`${result.cloningMode} preview`}
                />
                <p>
                  Active speech {result.raw.activeSeconds.toFixed(2)} →{" "}
                  {result.adjusted.activeSeconds.toFixed(2)} s · estimated target{" "}
                  {result.targetActiveSeconds.toFixed(2)} s
                </p>
                <p>
                  Loudness {result.raw.activeDbfs.toFixed(1)} →{" "}
                  {result.adjusted.activeDbfs.toFixed(1)} dBFS · peak{" "}
                  {result.adjusted.peakDbfs.toFixed(1)} dBFS
                </p>
                <p>
                  Median pitch {result.raw.medianPitchHz?.toFixed(0) ?? "—"} →{" "}
                  {result.adjusted.medianPitchHz?.toFixed(0) ?? "—"} Hz · reference{" "}
                  {result.reference.medianPitchHz?.toFixed(0) ?? "—"} Hz
                </p>
                {!!result.flags.length && <p>Review flags {result.flags.join(", ")}</p>}
              </div>
            ))}
          </div>
        )}
        {message && <p role="status">{message}</p>}
      </fieldset>
    </details>
  );
}
