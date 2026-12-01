import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { MAX_MP3_UPLOAD_BYTES } from "@/lib/permanent-audio/types";

type ScriptSnapshot = { script: string; fingerprint: string };

function comparisonText(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\p{P}]+/gu, "");
}

export function AudioMp3Upload({
  clipId,
  grade,
  requestJson,
  onCancel,
  onUploaded,
}: {
  clipId: string;
  grade: number;
  requestJson: (path: string, init?: RequestInit) => Promise<unknown>;
  onCancel: () => void;
  onUploaded: () => Promise<void>;
}) {
  const inputId = useId();
  const path = `/api/audio-manager?mp3=import&clip=${encodeURIComponent(clipId)}`;
  const [expected, setExpected] = useState<ScriptSnapshot>();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState<"compare" | "upload" | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void requestJson(path, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setExpected(value as ScriptSnapshot);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
    return () => controller.abort();
  }, [path, requestJson]);

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const compare = async () => {
    if (!file) return;
    setBusy("compare");
    setError("");
    setTranscript("");
    setConfirmed(false);
    try {
      const form = new FormData();
      form.set("file", new File([file], "recording.mp3", { type: "audio/mpeg" }));
      form.set("grade", String(grade));
      form.set("language", "my");
      const response = await fetch("/api/transcribe", { method: "POST", body: form });
      if (!response.ok) throw Error("Transcript unavailable. Listen and compare with the script.");
      const { text } = (await response.json()) as { text?: string };
      if (!text?.trim())
        throw Error("No speech was recognized. Listen and compare with the script.");
      setTranscript(text);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Transcript unavailable");
    } finally {
      setBusy(null);
    }
  };

  const upload = async () => {
    if (!file || !expected || !confirmed) return;
    setBusy("upload");
    setError("");
    try {
      await requestJson(path, {
        method: "POST",
        headers: { "Content-Type": "audio/mpeg", "X-Audio-Script-Reviewed": expected.fingerprint },
        body: file,
      });
      await onUploaded();
    } catch (error) {
      setConfirmed(false);
      setError(error instanceof Error ? error.message : "MP3 upload failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-3 rounded-lg border bg-background p-3 text-sm">
      <h3 className="font-semibold">Upload MP3 for this clip</h3>
      {expected ? (
        <>
          <div className={transcript ? "mt-2 grid gap-3 md:grid-cols-2" : "mt-2"}>
            <div>
              <h4 className="font-medium">Saved script</h4>
              <p className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-2 break-words">
                {expected.script}
              </p>
            </div>
            {transcript && (
              <div>
                <h4 className="font-medium">Transcript from MP3</h4>
                <p className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-2 break-words">
                  {transcript}
                </p>
              </div>
            )}
          </div>
          {transcript && (
            <p className="mt-2" role="status">
              {comparisonText(expected.script) === comparisonText(transcript)
                ? "The transcript matches after normalizing punctuation and spacing."
                : "The transcript differs from the saved script. Listen for missing or changed words before confirming."}
            </p>
          )}
          <label htmlFor={inputId} className="mt-3 block font-medium">
            MP3 file (up to 8 MB)
          </label>
          <input
            id={inputId}
            className="mt-1 block max-w-full"
            type="file"
            accept=".mp3,audio/mpeg"
            disabled={busy !== null}
            onChange={(event) => {
              const chosen = event.currentTarget.files?.[0] ?? null;
              const valid =
                chosen &&
                (chosen.type === "audio/mpeg" || /\.mp3$/i.test(chosen.name)) &&
                chosen.size > 0 &&
                chosen.size <= MAX_MP3_UPLOAD_BYTES;
              setFile(valid ? chosen : null);
              setError(chosen && !valid ? "Choose an MP3 file up to 8 MB" : "");
              setTranscript("");
              setConfirmed(false);
            }}
          />
          {preview && file && (
            <audio
              className="mt-3 w-full"
              controls
              src={preview}
              aria-label="Preview selected MP3"
            />
          )}
          {file && (
            <>
              <Button
                className="mt-3"
                size="sm"
                variant="outline"
                disabled={busy !== null}
                onClick={() => void compare()}
              >
                {busy === "compare" ? "Comparing…" : "Compare transcript (may use AI credits)"}
              </Button>
              <label className="mt-3 flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={confirmed}
                  disabled={busy !== null}
                  onChange={(event) => setConfirmed(event.currentTarget.checked)}
                />
                I listened and confirmed this recording matches the saved script.
              </label>
            </>
          )}
        </>
      ) : (
        !error && <p role="status">Loading the saved script…</p>
      )}
      {error && (
        <p className="mt-2 text-destructive" role="alert">
          {error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={!file || !confirmed || busy !== null}
          onClick={() => void upload()}
        >
          {busy === "upload" ? "Uploading…" : "Upload for review"}
        </Button>
        <Button size="sm" variant="outline" disabled={busy !== null} onClick={onCancel}>
          Close upload
        </Button>
      </div>
    </div>
  );
}
