import { createClientOnlyFn } from "@tanstack/react-start";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { MAX_MP3_UPLOAD_BYTES } from "@/lib/permanent-audio/types";

type ScriptSnapshot = { script: string; fingerprint: string };
type AudioPart = { id: number; file: File };

const combineParts = createClientOnlyFn(async (files: File[]) => {
  const { joinMp3Parts } = await import("@/lib/permanent-audio/join-mp3.client");
  return joinMp3Parts(files);
});

function PartPreview({ file, number }: { file: File; number: number }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url ? (
    <audio
      className="w-full"
      controls
      preload="none"
      src={url}
      aria-label={`Preview part ${number}`}
    />
  ) : null;
}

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
  const [parts, setParts] = useState<AudioPart[]>([]);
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

  const updateParts = (next: AudioPart[]) => {
    setParts(next);
    setTranscript("");
    setConfirmed(false);
    setError("");
  };

  const movePart = (from: number, to: number) => {
    const reordered = [...parts];
    [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
    updateParts(reordered);
  };

  const compare = async () => {
    if (!parts.length) return;
    setBusy("compare");
    setError("");
    setTranscript("");
    setConfirmed(false);
    try {
      const transcripts: string[] = [];
      for (const [index, { file }] of parts.entries()) {
        const form = new FormData();
        form.set("file", new File([file], "recording.mp3", { type: "audio/mpeg" }));
        form.set("grade", String(grade));
        form.set("language", "my");
        const response = await fetch("/api/transcribe", { method: "POST", body: form });
        if (!response.ok)
          throw Error(
            `Transcript unavailable for part ${index + 1}. Listen and compare with the script.`,
          );
        const { text } = (await response.json()) as { text?: string };
        if (!text?.trim())
          throw Error(
            `No speech was recognized in part ${index + 1}. Listen and compare with the script.`,
          );
        transcripts.push(text);
      }
      setTranscript(transcripts.join("\n\n"));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Transcript unavailable");
    } finally {
      setBusy(null);
    }
  };

  const upload = async () => {
    if (!parts.length || !expected || !confirmed) return;
    setBusy("upload");
    setError("");
    try {
      let body: Blob = parts[0].file;
      if (parts.length > 1) {
        body = await combineParts(parts.map(({ file }) => file));
      }
      await requestJson(path, {
        method: "POST",
        headers: { "Content-Type": "audio/mpeg", "X-Audio-Script-Reviewed": expected.fingerprint },
        body,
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
            MP3 files (up to 8 MB total)
          </label>
          <input
            id={inputId}
            className="mt-1 block max-w-full"
            type="file"
            accept=".mp3,audio/mpeg"
            multiple
            disabled={busy !== null}
            onChange={(event) => {
              const chosen = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              if (!chosen.length) return;
              setConfirmed(false);
              if (
                chosen.some(
                  (file) =>
                    (!/\.mp3$/i.test(file.name) && file.type !== "audio/mpeg") || !file.size,
                )
              ) {
                setError("Choose complete MP3 files.");
                return;
              }

              const nextId = Math.max(0, ...parts.map(({ id }) => id)) + 1;
              const ordered = chosen
                .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
                .map((file, index) => ({ id: nextId + index, file }));
              const next = [...parts, ...ordered];
              if (next.reduce((total, { file }) => total + file.size, 0) > MAX_MP3_UPLOAD_BYTES) {
                setError("MP3 files can be up to 8 MB in total.");
                return;
              }
              updateParts(next);
            }}
          />
          {parts.length > 1 && (
            <p className="mt-2 text-muted-foreground">
              Parts play from top to bottom and are combined into one MP3 for review.
            </p>
          )}
          {!!parts.length && (
            <ol className="mt-3 space-y-2" aria-label="MP3 playback order">
              {parts.map(({ id, file }, index) => (
                <li key={id} className="space-y-2 rounded-md border p-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 break-all">
                      {index + 1}. {file.name}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {parts.length > 1 && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy !== null || index === 0}
                            aria-label={`Move part ${index + 1} up`}
                            onClick={() => movePart(index, index - 1)}
                          >
                            Up
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy !== null || index === parts.length - 1}
                            aria-label={`Move part ${index + 1} down`}
                            onClick={() => movePart(index, index + 1)}
                          >
                            Down
                          </Button>
                        </>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy !== null}
                        aria-label={`Remove part ${index + 1}`}
                        onClick={() => updateParts(parts.filter((part) => part.id !== id))}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                  <PartPreview file={file} number={index + 1} />
                </li>
              ))}
            </ol>
          )}
          {!!parts.length && (
            <>
              <Button
                className="mt-3"
                size="sm"
                variant="outline"
                disabled={busy !== null}
                onClick={() => void compare()}
              >
                {busy === "compare"
                  ? "Comparing…"
                  : "Compare transcript (may use AI credits per part)"}
              </Button>
              <label className="mt-3 flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={confirmed}
                  disabled={busy !== null}
                  onChange={(event) => setConfirmed(event.currentTarget.checked)}
                />
                I listened and confirmed the audio matches the saved script in this order.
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
          disabled={!parts.length || !confirmed || busy !== null}
          onClick={() => void upload()}
        >
          {busy === "upload" ? "Preparing and uploading…" : "Upload for review"}
        </Button>
        <Button size="sm" variant="outline" disabled={busy !== null} onClick={onCancel}>
          Close upload
        </Button>
      </div>
    </div>
  );
}
