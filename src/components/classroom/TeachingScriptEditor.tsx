import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MAX_TEACHING_SCRIPT_CHARS } from "@/lib/permanent-audio/types";
import { isValidTeachingClip, TEACHING_CLIP_MAX } from "@/lib/classroom/teaching-script";
import { lessonClipCount, spokenStepAt, type ReadingLesson } from "@/lib/classroom/types";

type ScriptClip = {
  id: string;
  source: "classroom" | "walkthrough";
  order: number;
  draft: boolean;
  text: string;
};

const stepLabels = {
  english: "English",
  translation: "Translation",
  explanation: "Explanation",
  reasoning: "Reasoning",
};

export function TeachingScriptEditor({
  lesson,
  editable,
  titleForSegment,
  onSaved,
  review,
}: {
  lesson: ReadingLesson;
  review?: {
    narration: string[];
    busy: boolean;
    save: (index: number, text: string) => Promise<void>;
    regenerate: (index: number) => void;
  };
  editable: boolean;
  onSaved?: () => void;
  titleForSegment?: (index: number) => string;
}) {
  const scriptLengthId = useId();
  const [clips, setClips] = useState<ScriptClip[]>([]);
  const request = useRef<Promise<ScriptClip[]> | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [openedClip, setOpenedClip] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedId, setSavedId] = useState("");
  const [error, setError] = useState("");
  const section = lesson.section ?? "reading";
  const maxLength = review ? TEACHING_CLIP_MAX : MAX_TEACHING_SCRIPT_CHARS;
  const locked = busy || review?.busy;
  const steps = lesson.segments.map(
    () => [] as (ReturnType<typeof spokenStepAt> & { order: number })[],
  );
  for (let cursor = 0; cursor < lessonClipCount(lesson); cursor++) {
    const step = spokenStepAt(lesson, cursor);
    steps[step.segmentIndex].push({ ...step, order: cursor + 1 });
  }
  const classroom = new Map(
    clips.filter((clip) => clip.source === "classroom").map((clip) => [clip.order, clip]),
  );

  function loadScripts() {
    if (!request.current) {
      setError("");
      const query = new URLSearchParams({
        scripts: "1",
        grade: String(lesson.grade),
        unit: String(lesson.unit),
        section,
      });
      request.current = fetch("/api/audio-manager?" + query, { cache: "no-store" })
        .then(async (response) => {
          const data = await response.json();
          if (!response.ok || !Array.isArray(data.clips))
            throw Error(data.error ?? "Could not load scripts");
          const items: ScriptClip[] = data.clips;
          setClips(items);
          setLoaded(true);
          return items;
        })
        .catch((err: unknown) => {
          request.current = null;
          setError(err instanceof Error ? err.message : "Could not load scripts");
          return [];
        });
    }
    return request.current;
  }

  async function startEdit(source: ScriptClip["source"], order: number) {
    if (editing || openedClip || locked) return;
    setSavedId("");
    if (review) {
      setEditing({ id: String(order), text: review.narration[order - 1] });
      return;
    }
    setOpenedClip(source + ":" + order);
    const items = loaded ? clips : await loadScripts();
    const clip = items.find((item) => item.source === source && item.order === order);
    if (clip) setEditing({ id: clip.id, text: clip.text });
    setOpenedClip("");
  }

  async function save(clip: ScriptClip, text: string) {
    if (
      locked ||
      !text ||
      text.length > maxLength ||
      text === clip.text.trim() ||
      (review && !isValidTeachingClip(text))
    )
      return;
    setBusy(true);
    setError("");
    try {
      if (review) {
        await review.save(clip.order - 1, text);
        setEditing(null);
        setSavedId(clip.id);
        return;
      }
      const response = await fetch("/api/audio-manager", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save-script",
          ids: [clip.id],
          script: text,
          confirmed: true,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw Error(data.error ?? "Could not save script");
      setClips((previous) =>
        previous.map((item) => (item.id === clip.id ? { ...item, text, draft: true } : item)),
      );
      setEditing(null);
      setSavedId(clip.id);
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save script");
    } finally {
      setBusy(false);
    }
  }

  function scriptRow(
    source: ScriptClip["source"],
    order: number,
    label: string,
    original: string,
    clip?: ScriptClip,
  ) {
    if (review)
      clip = { id: String(order), source, order, text: review.narration[order - 1], draft: false };
    const active = editing && clip && editing.id === clip.id;
    const draft = active ? editing.text.trim() : "";
    return (
      <div key={order} className="space-y-2 border-t py-3 text-sm leading-loose">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-medium">
            {label}
            {clip?.draft && <span className="ml-2 text-xs text-primary">Saved draft</span>}
          </p>
          {editable && !active && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={locked || !!editing || !!openedClip || (loaded && !clip)}
              onClick={() => void startEdit(source, order)}
            >
              {openedClip === source + ":" + order ? "Loading…" : "Edit script"}
            </Button>
          )}
          {review && !active && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={locked || !!editing}
              onClick={() => {
                setSavedId("");
                review.regenerate(order - 1);
              }}
            >
              Regenerate clip
            </Button>
          )}
        </div>
        {active && clip ? (
          <>
            <Textarea
              aria-label={label + " narration text"}
              aria-describedby={scriptLengthId}
              rows={8}
              value={editing.text}
              disabled={locked}
              onChange={(event) => setEditing({ id: clip.id, text: event.target.value })}
            />
            <p
              id={scriptLengthId}
              className={draft.length > maxLength ? "text-destructive" : "text-muted-foreground"}
            >
              {draft.length.toLocaleString()} / {maxLength.toLocaleString()} characters
            </p>
            {review && draft && !isValidTeachingClip(draft) && draft.length <= maxLength && (
              <p className="text-destructive">
                Remove colons, quotes, brackets, slashes and hyphens from spoken narration.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                disabled={
                  locked ||
                  !draft ||
                  (review && !isValidTeachingClip(draft)) ||
                  draft.length > maxLength ||
                  draft === clip.text.trim()
                }
                onClick={() => void save(clip, draft)}
              >
                {busy ? "Saving…" : "Save script"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={locked}
                onClick={() => {
                  setEditing(null);
                  setError("");
                }}
              >
                Cancel
              </Button>
            </div>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
          </>
        ) : (
          <p className="whitespace-pre-wrap">{clip?.text ?? original}</p>
        )}
        {clip && savedId === clip.id && (
          <p role="status" className="text-primary">
            {review
              ? "Draft saved for review."
              : "Saved. Audio Manager will use this draft for the next generation."}
          </p>
        )}
      </div>
    );
  }

  return (
    <>
      {lesson.segments.map((segment, index) => (
        <details
          key={segment.id}
          className="rounded-lg border p-4"
          onToggle={(event) => {
            if (!review && editable && event.currentTarget.open && !loaded) void loadScripts();
          }}
        >
          <summary className="cursor-pointer">
            {titleForSegment?.(index) ?? index + 1 + ". " + segment.english}
          </summary>
          <div className="mt-3">
            {steps[index].map(({ order, step, narration, parts, partIndex, originalCursor }) =>
              scriptRow(
                "classroom",
                order,
                stepLabels[step] +
                  " · Clip " +
                  (originalCursor + 1) +
                  (parts ? " · Part " + (partIndex + 1) + "/" + parts.length : ""),
                narration,
                classroom.get(order),
              ),
            )}
          </div>
        </details>
      ))}
      {lesson.grade === 11 && section === "grammar" && (
        <details
          className="rounded-lg border p-4"
          onToggle={(event) => {
            if (event.currentTarget.open && !loaded) void loadScripts();
          }}
        >
          <summary className="cursor-pointer">Textbook walkthrough</summary>
          <div className="mt-3">
            {!loaded && !error && <p role="status">Loading scripts…</p>}
            {clips
              .filter((clip) => clip.source === "walkthrough")
              .map((clip) =>
                scriptRow("walkthrough", clip.order, "Clip " + clip.order, clip.text, clip),
              )}
          </div>
        </details>
      )}
      {error && !editing && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
