import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type ScriptClip = {
  id: string;
  source: string;
  order: number;
  part?: { number: number; total: number };
  draft: boolean;
  text: string;
};

export function TeachingScriptEditor({
  grade,
  unit,
  section,
}: {
  grade: number;
  unit: number;
  section: string;
}) {
  const [clips, setClips] = useState<ScriptClip[] | null>(null);
  const [selected, setSelected] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const clip = clips?.[selected];
  const draft = text.trim();
  const changed = clip && draft !== clip.text.trim();

  async function open() {
    setError("");
    setSaved(false);
    setBusy(true);
    try {
      const response = await fetch(
        "/api/audio-manager?scripts=1&grade=" + grade + "&unit=" + unit + "&section=" + section,
        { cache: "no-store" },
      );
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Could not load scripts");
      setClips(data.clips);
      setSelected(0);
      setText(data.clips[0]?.text ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load scripts");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!clip || !changed || !draft || draft.length > 3500 || busy) return;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const response = await fetch("/api/audio-manager", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save-script",
          ids: [clip.id],
          script: draft,
          confirmed: true,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Could not save script");
      setClips(
        (previous) =>
          previous?.map((item) =>
            item.id === clip.id ? { ...item, text: draft, draft: true } : item,
          ) ?? null,
      );
      setText(draft);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save script");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Audio narration script</h2>
        <Button
          type="button"
          variant="outline"
          aria-expanded={!!clips}
          disabled={busy}
          onClick={() => {
            if (!clips) {
              void open();
            } else if (!changed || window.confirm("Discard unsaved script changes?")) {
              setClips(null);
              setError("");
              setSaved(false);
            }
          }}
        >
          {clips ? "Close editor" : busy ? "Loading scripts…" : "Edit script"}
        </Button>
      </div>
      {clips?.length === 0 && <p>No fixed audio scripts for this lesson yet.</p>}
      {clip && (
        <>
          <p className="text-sm text-muted-foreground">
            Saving sends the draft to Audio Manager. Generate and review the replacement there. The
            currently approved audio stays available until you approve a replacement.
          </p>
          <label className="block space-y-1 text-sm font-medium">
            Narration clip
            <select
              className="block w-full rounded-lg border bg-background p-2"
              value={selected}
              disabled={busy}
              onChange={(event) => {
                if (changed && !window.confirm("Discard unsaved script changes?")) return;
                const next = Number(event.target.value);
                if (!clips?.[next]) return;
                setSelected(next);
                setText(clips[next].text);
                setError("");
                setSaved(false);
              }}
            >
              {clips?.map((item, index) => (
                <option key={item.id} value={index}>
                  {item.source === "walkthrough" ? "Textbook walkthrough" : "AI Classroom"}
                  {" · Clip "}
                  {item.order}
                  {item.part ? " · Part " + item.part.number + "/" + item.part.total : ""}
                  {item.draft ? " · Saved draft" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm font-medium">
            Narration text
            <Textarea
              rows={9}
              value={text}
              disabled={busy}
              onChange={(event) => {
                setText(event.target.value);
                setSaved(false);
              }}
            />
          </label>
          <Button
            type="button"
            disabled={!changed || !draft || draft.length > 3500 || busy}
            onClick={() => void save()}
          >
            {busy ? "Saving…" : "Save script"}
          </Button>
          {draft.length > 3500 && (
            <p className="text-sm text-destructive">Use 3,500 characters or fewer for this clip.</p>
          )}
        </>
      )}
      {saved && (
        <p role="status">Saved. Audio Manager will use this draft for the next generation.</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
