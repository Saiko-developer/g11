import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { getUnitLesson, type UnitSkill } from "@/lib/classroom/unit-course";
import { CLASSROOM_STEPS, segmentNarration } from "@/lib/classroom/types";
import { classroomRequest } from "./useClassroom";

/** Rendered only inside the admin setup; API independently checks the admin role. */
export function UnitScriptReview({
  skill,
  grade = 10,
  unit = 1,
}: {
  skill: UnitSkill;
  grade?: 10 | 11;
  unit?: number;
}) {
  const lesson = getUnitLesson(grade, unit, skill)!;
  const [hash, setHash] = useState("");
  const [published, setPublished] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    void fetch(`/api/classroom?grade=${grade}&lessonId=${lesson.id}`, {
      cache: "no-store",
      signal: abort.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw new Error("Section setup ကို ချိတ်ဆက်မရပါ။");
        const data = await r.json();
        if (!abort.signal.aborted) {
          setHash(data.contentHash);
          setPublished(data.published);
        }
      })
      .catch((err) => {
        if (!abort.signal.aborted) setError(err.message);
      });
    return () => abort.abort();
  }, [lesson.id, grade]);
  const approve = async () => {
    setBusy(true);
    setError("");
    try {
      await classroomRequest(grade, {
        action: "approve",
        lessonId: lesson.id,
        contentHash: hash,
        acknowledge: true,
      });
      setPublished(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="space-y-4 rounded-xl border p-5">
      <h2 className="text-xl font-bold">
        Grade {grade} · Unit {unit} · {skill} ဆရာပြောစာသား စစ်ဆေးရန်
      </h2>
      <p className="text-sm leading-loose">
        စာအုပ်အကြောင်းအရာနဲ့ ဆက်စပ်ရေးထားသော သင်ကြားရေးမူကြမ်းပါ။ အတည်ပြုပြီးမှ ကျောင်းသားအသံအတန်း
        ဖွင့်နိုင်ပါမယ်။ အသံကို ပထမဆုံးလိုအပ်ချိန်မှာ ပြင်ဆင်ပြီး shared cache ထဲ သိမ်းပါမယ်။
      </p>
      {grade === 10 && unit === 1 && skill === "grammar" && (
        <NarrationDraftEditor lessonId={lesson.id} />
      )}
      {lesson.segments.map((s, i) => (
        <details key={s.id} className="rounded-lg border p-4">
          <summary>
            {i + 1}.{" "}
            {lesson.section === "writing" ? `${lesson.title} · သင်ကြားပိုင်း ${i + 1}` : s.english}
          </summary>
          {CLASSROOM_STEPS.map((step) => (
            <p key={step} className="mt-4 whitespace-pre-wrap text-sm leading-loose">
              {segmentNarration(s, step)}
            </p>
          ))}
        </details>
      ))}
      {published ? (
        <p role="status">ဒီ script version ကို အတည်ပြုပြီးပါပြီ။</p>
      ) : (
        <>
          <label className="flex gap-3 text-sm leading-loose">
            <input
              type="checkbox"
              checked={reviewed}
              onChange={(e) => setReviewed(e.target.checked)}
            />
            သင်ကြားရေးစာသားအားလုံးကို စာအုပ်နဲ့ တိုက်စစ်ပြီး ကျောင်းသားများအတွက် ဖွင့်ရန်
            အတည်ပြုပါသည်။
          </label>
          <Button disabled={!reviewed || !hash || busy} onClick={() => void approve()}>
            ကျောင်းသားသင်ကြားမှု ဖွင့်မယ်
          </Button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

type EditableNarrationClip = {
  id: string;
  lesson_id: string;
  grade: number;
  unit: number;
  section: string;
  source: string;
  segment_order: number;
  editable?: boolean;
  script: string;
  script_draft?: string | null;
  versions: { script_text?: string | null }[];
};

function currentNarration(clip: EditableNarrationClip) {
  return clip.script_draft ?? clip.versions.find((v) => v.script_text)?.script_text ?? clip.script;
}

/** Use the same authenticated catalog and draft endpoint as Audio Manager. */
function NarrationDraftEditor({ lessonId }: { lessonId: string }) {
  const [clips, setClips] = useState<EditableNarrationClip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void fetch("/api/audio-manager", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not load explanation scripts");
        if (!Array.isArray(data.clips)) throw new Error("Invalid audio catalog");
        if (controller.signal.aborted) return;
        setClips(
          (data.clips as EditableNarrationClip[])
            .filter((clip) =>
              clip.lesson_id === lessonId && clip.grade === 10 && clip.unit === 1 &&
              clip.section === "grammar" && clip.source === "classroom" && clip.editable === true
            )
            .sort((a, b) => a.segment_order - b.segment_order),
        );
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Could not load scripts");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [lessonId]);

  async function save(clip: EditableNarrationClip) {
    const script = draft.trim();
    if (saving || !script || script.length > 3500 || editing !== clip.id) return;
    if (script === currentNarration(clip)) {
      setEditing(null);
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/audio-manager", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save-script", ids: [clip.id], script, confirmed: true }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error ?? "Could not save script");
      setClips((previous) => previous.map((item) =>
        item.id === clip.id ? { ...item, script_draft: script } : item,
      ));
      setEditing(null);
      setMessage("Script saved. Audio Manager will use this draft when you queue updated audio.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save script");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4" aria-label="Editable explanation scripts">
      <h3 className="font-semibold">Edit explanation scripts</h3>
      <p className="text-sm text-muted-foreground">
        Saved drafts appear in Audio Manager. Existing approved audio remains unchanged until
        you generate and approve a new version. Saving does not generate audio.
      </p>
      {loading && <p role="status">Loading scripts…</p>}
      {!loading && !error && clips.length === 0 && (
        <p role="status">No registered clips found. Register the current catalog in Audio Manager first.</p>
      )}
      {clips.map((clip) => (
        <details key={clip.id} className="space-y-2 rounded-lg border p-3">
          <summary className="cursor-pointer font-medium">Explanation clip {clip.segment_order}</summary>
          {editing === clip.id ? (
            <div className="space-y-2">
              <textarea
                aria-label={`Explanation script ${clip.segment_order}`}
                className="w-full rounded border bg-background p-2 text-sm"
                rows={8}
                maxLength={3500}
                value={draft}
                disabled={saving}
                onChange={(event) => setDraft(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">{draft.length}/3500</p>
              <div className="flex gap-2">
                <Button disabled={saving || !draft.trim()} onClick={() => void save(clip)}>
                  {saving ? "Saving…" : "Save changes"}
                </Button>
                <Button variant="outline" disabled={saving} onClick={() => setEditing(null)}>Cancel</Button>
              </div>
            </div>
          ) : (
            <>
              <p className="whitespace-pre-wrap text-sm leading-loose">{currentNarration(clip)}</p>
              <Button size="sm" variant="outline" disabled={saving} onClick={() => {
                setEditing(clip.id);
                setDraft(currentNarration(clip));
                setMessage("");
                setError("");
              }}>Edit script</Button>
            </>
          )}
        </details>
      ))}
      {message && <p role="status" className="text-sm">{message}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
