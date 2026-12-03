import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { boardSupportSchema, type Grade12BoardSupport } from "@/lib/classroom/grade12-board";
import type { Grade12Skill } from "@/data/grade12/syllabus";

type Clip = {
  id: string;
  order: number;
  text: string;
  narrationHash: string;
  support: Grade12BoardSupport | null;
  audioApproved: boolean;
  registered: boolean;
};

export function Grade12SupportReview({ unit, skill }: { unit: number; skill: Grade12Skill }) {
  const [open, setOpen] = useState(false);
  const [clips, setClips] = useState<Clip[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const url = `/api/teaching-script?mode=board-support&unit=${unit}&skill=${skill}`;
  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    void fetch(url, { signal: abort.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const { clips } = (await r.json()) as { clips: Clip[] };
        if (!abort.signal.aborted) setClips(clips);
      })
      .catch(() => {
        if (!abort.signal.aborted) setError("Could not load support notes.");
      });
    return () => abort.abort();
  }, [open, url, revision]);
  return (
    <details
      className="space-y-3 rounded-xl border p-4"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold">Review whiteboard support</summary>
      {open && (
        <>
          <p className="text-sm text-muted-foreground">
            Review notes against the saved narration. Once every clip has reviewed notes and
            approved audio for the same script, the section can open to students.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              setError("");
              setRevision((n) => n + 1);
            }}
          >
            Reload saved narration
          </Button>
          {error && <p role="alert">{error}</p>}
          {clips?.length === 0 && <p>Add your narration in Teaching Setup first.</p>}
          {clips?.map((clip) => (
            <ReviewClip
              key={`${clip.id}:${clip.narrationHash}:${revision}`}
              clip={clip}
              url={url}
              skill={skill}
            />
          ))}
        </>
      )}
    </details>
  );
}

function ReviewClip({ clip, url, skill }: { clip: Clip; url: string; skill: Grade12Skill }) {
  const [title, setTitle] = useState(clip.support?.title ?? "");
  const [notes, setNotes] = useState(clip.support?.notes.join("\n") ?? "");
  const [focus, setFocus] = useState(clip.support?.focus.join("\n") ?? "");
  const [formulas, setFormulas] = useState(clip.support?.formulas.join("\n") ?? "");
  const [example, setExample] = useState(clip.support?.example ?? "");
  const [incorrect, setIncorrect] = useState(clip.support?.incorrect ?? "");
  const [check, setCheck] = useState(clip.support?.check ?? "");
  const [writingPhase, setWritingPhase] = useState(clip.support?.writingPhase?.toString() ?? "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const lines = (value: string) =>
    value
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  async function approve() {
    const support = boardSupportSchema.safeParse({
      title,
      notes: lines(notes),
      focus: lines(focus),
      formulas: lines(formulas),
      example,
      incorrect,
      check,
      ...(writingPhase && { writingPhase: Number(writingPhase) }),
      ...(clip.support?.guidanceOnly && { guidanceOnly: true }),
      ...(example === clip.support?.example && { parts: clip.support?.parts }),
    });
    if (!support.success) {
      setMessage("Enter a title and one to six concise notes. Check the field lengths.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clip: clip.id,
          narrationHash: clip.narrationHash,
          support: support.data,
        }),
      });
      if (!response.ok) throw Error((await response.json()).error);
      setMessage("Support approved for this narration.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not approve support.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="space-y-3 rounded-lg border p-3">
      <summary className="cursor-pointer">
        Clip {clip.order} · {clip.support?.title ?? "Support needed"}
        {" · "}
        {clip.audioApproved ? "Audio approved" : "Audio pending"}
      </summary>
      <p className="max-h-48 overflow-auto whitespace-pre-wrap rounded border p-3 text-sm">
        {clip.text}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {(
          [
            ["Title", title, setTitle],
            ["Notes, one per line", notes, setNotes],
            ["Highlights, one per line", focus, setFocus],
            ["Formulas, one per line", formulas, setFormulas],
            ["Example", example, setExample],
            ["Incorrect example", incorrect, setIncorrect],
            ["Understanding check", check, setCheck],
          ] as const
        ).map(([label, value, set]) => (
          <label key={label} className="text-sm">
            {label}
            <textarea
              className="block w-full rounded border bg-background p-2"
              value={value}
              onChange={(event) => {
                set(event.target.value);
                setMessage("");
              }}
            />
          </label>
        ))}
      </div>
      {skill === "writing" && (
        <label className="block text-sm">
          Writing stage
          <select
            className="ml-2 rounded border bg-background p-2"
            value={writingPhase}
            onChange={(event) => setWritingPhase(event.target.value)}
          >
            <option value="">Choose a stage</option>
            <option value="0">Understand the task</option>
            <option value="1">Organise ideas</option>
            <option value="2">Choose grammar</option>
            <option value="3">Write and revise</option>
          </select>
        </label>
      )}
      {clip.support?.guidanceOnly && (
        <p className="text-sm text-muted-foreground">
          This narration directs students to self-study. Add a teaching clip before opening the
          classroom.
        </p>
      )}
      {!clip.registered && (
        <p className="text-sm text-muted-foreground">
          Choose Prepare Audio to register this clip for review.
        </p>
      )}
      <Button disabled={busy || !clip.registered} onClick={() => void approve()}>
        Approve support notes
      </Button>
      {message && <p role="status">{message}</p>}
    </details>
  );
}
