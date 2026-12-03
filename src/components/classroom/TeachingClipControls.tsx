import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { forbiddenGrade12Speech } from "@/lib/classroom/grade12-narration";
import type { TeachingGrade, TeachingSkill } from "@/lib/classroom/curriculum-catalog";
import { MAX_TEACHING_SCRIPT_CHARS } from "@/lib/permanent-audio/types";

type Clip = {
  id: string;
  order: number;
  source: "classroom" | "walkthrough" | "grade12-grammar" | "supplemental";
  lessonTitle?: string;
  removed: boolean;
  text: string;
};

export function TeachingClipControls({
  grade,
  unit,
  section,
}: {
  grade: TeachingGrade;
  unit: number;
  section: TeachingSkill;
}) {
  const textId = useId();
  const [clips, setClips] = useState<Clip[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const draft = text.trim();
  const invalidSpeech = grade === 12 && forbiddenGrade12Speech.test(draft);
  const selection = { grade, unit, section };
  const url =
    "/api/audio-manager?" +
    new URLSearchParams({
      scripts: "1",
      grade: String(grade),
      unit: String(unit),
      section,
    });

  async function refresh() {
    const response = await fetch(url, { cache: "no-store" });
    const data = await response.json();
    if (!response.ok || !Array.isArray(data.clips))
      throw Error(data.error ?? "Could not load narration clips.");
    setClips(data.clips);
  }

  async function run(action?: "add-script" | "remove-script" | "restore-script", id?: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      if (action) {
        const response = await fetch("/api/audio-manager", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            confirmed: true,
            ...(id ? { ids: [id] } : { lesson: selection, script: draft }),
          }),
        });
        const data = await response.json();
        if (!response.ok || !data.ok) throw Error(data.error ?? "Could not update the clip.");
        if (action === "add-script") {
          setAdding(false);
          setText("");
          setMessage("Clip added. It is ready for audio preparation in Audio Manager.");
        } else {
          setRemoving(null);
          setClips(
            (current) =>
              current?.map((clip) =>
                clip.id === id ? { ...clip, removed: action === "remove-script" } : clip,
              ) ?? null,
          );
          setMessage(action === "remove-script" ? "Clip removed." : "Clip restored.");
          return;
        }
      }
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update narration clips.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details
      className="rounded-lg border p-3"
      onToggle={(event) => {
        if (event.currentTarget.open && !clips && !busy) void run();
      }}
    >
      <summary className="cursor-pointer font-semibold">Narration clip controls</summary>
      <div className="mt-3 space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => setAdding(true)} disabled={busy || adding}>
            Add clip
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void run()}
            disabled={busy}
          >
            Refresh list
          </Button>
        </div>
        {adding && (
          <div className="space-y-2">
            <label htmlFor={textId} className="text-sm font-medium">
              New clip narration
            </label>
            <Textarea
              id={textId}
              rows={5}
              value={text}
              disabled={busy}
              onChange={(event) => setText(event.target.value)}
            />
            {invalidSpeech && (
              <p className="text-sm text-destructive">
                Remove colons, quotes, brackets, slashes and hyphens from spoken narration.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Added clips enter Audio Manager as supplemental narration. Generate or upload audio
              there.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                disabled={
                  busy || !draft || draft.length > MAX_TEACHING_SCRIPT_CHARS || invalidSpeech
                }
                onClick={() => void run("add-script")}
              >
                Save new clip
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => setAdding(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
        {busy && (
          <p role="status" className="text-sm text-muted-foreground">
            Updating narration clips…
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="text-sm text-primary">
            {message}
          </p>
        )}
        {clips?.length === 0 && (
          <p className="text-sm text-muted-foreground">This section has no narration clips yet.</p>
        )}
        {Boolean(clips?.length) && (
          <ul className="divide-y rounded-lg border">
            {clips?.map((clip) => {
              const title =
                clip.lessonTitle ??
                (clip.source === "walkthrough" ? "Textbook walkthrough" : "AI Classroom");
              return (
                <li key={clip.id} className="space-y-2 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="font-medium">
                        {title} · Clip {clip.order}
                        {clip.removed ? " · Removed" : ""}
                      </p>
                      <p className="line-clamp-2 text-muted-foreground">{clip.text}</p>
                    </div>
                    {clip.removed ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void run("restore-script", clip.id)}
                      >
                        Restore clip
                      </Button>
                    ) : (
                      removing !== clip.id && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => setRemoving(clip.id)}
                        >
                          Delete clip
                        </Button>
                      )
                    )}
                  </div>
                  {removing === clip.id && (
                    <>
                      <p className="text-sm">
                        Remove this clip? Its audio and version history will remain available for
                        restoration.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={busy}
                          onClick={() => void run("remove-script", clip.id)}
                        >
                          Confirm delete
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => setRemoving(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </details>
  );
}
