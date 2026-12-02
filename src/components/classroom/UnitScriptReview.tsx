import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { getUnitLesson, type UnitSkill } from "@/lib/classroom/unit-course";
import { TeachingScriptEditor } from "./TeachingScriptEditor";
import { classroomRequest } from "./useClassroom";

/** Rendered only inside the admin setup; API independently checks the admin role. */
export function UnitScriptReview({
  skill,
  grade = 10,
  unit = 1,
}: {
  skill: UnitSkill;
  grade?: 10 | 11 | 12;
  unit?: number;
}) {
  const lesson = getUnitLesson(grade, unit, skill)!;
  const [hash, setHash] = useState("");
  const [published, setPublished] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [canApprove, setCanApprove] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [grammarNarration, setGrammarNarration] = useState<string[]>([]);
  useEffect(() => {
    const abort = new AbortController();
    void fetch(
      `/api/classroom?grade=${grade}&lessonId=${lesson.id}${grade === 12 ? "&review=1" : ""}`,
      {
        cache: "no-store",
        signal: abort.signal,
      },
    )
      .then(async (r) => {
        if (!r.ok) throw new Error("Section setup ကို ချိတ်ဆက်မရပါ။");
        const data = await r.json();
        if (!abort.signal.aborted) {
          setHash(data.contentHash);
          setPublished(data.published);
          setCanApprove(data.canApprove !== false);
          if (grade === 12 && skill === "grammar") setGrammarNarration(data.reviewNarration ?? []);
        }
      })
      .catch((err) => {
        if (!abort.signal.aborted) setError(err.message);
      });
    return () => abort.abort();
  }, [lesson.id, grade, refresh, skill]);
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
        {grade === 12
          ? "ဒီမူကြမ်းကို အတည်ပြုပြီး Audio Manager မှာ အသံကို ကိုယ်တိုင် ထုတ်လုပ်၊ စစ်ဆေးနိုင်ပါတယ်။ အတည်ပြုထားတဲ့ အသံဖိုင်ကိုပဲ ကျောင်းသားအတန်းမှာ သုံးပါမယ်။"
          : "စာအုပ်အကြောင်းအရာနဲ့ ဆက်စပ်ရေးထားသော သင်ကြားရေးမူကြမ်းပါ။ အတည်ပြုပြီးမှ ကျောင်းသားအသံအတန်း ဖွင့်နိုင်ပါမယ်။ အသံကို ပထမဆုံးလိုအပ်ချိန်မှာ ပြင်ဆင်ပြီး shared cache ထဲ သိမ်းပါမယ်။"}
      </p>
      {grade === 12 && skill === "grammar" && grammarNarration.length ? (
        grammarNarration.map((text, index) => (
          <details key={index} className="rounded-lg border p-4">
            <summary>Existing Grammar Clip {index + 1}</summary>
            <p className="mt-2 whitespace-pre-wrap">{text}</p>
          </details>
        ))
      ) : (
        <TeachingScriptEditor
          lesson={lesson}
          editable={grade === 12 ? skill !== "grammar" : skill === "grammar" || skill === "writing"}
          onSaved={
            grade === 12
              ? () => {
                  setReviewed(false);
                  setHash("");
                  setPublished(false);
                  setRefresh((value) => value + 1);
                }
              : undefined
          }
          titleForSegment={
            skill === "writing"
              ? (index) => index + 1 + ". " + lesson.title + " · သင်ကြားပိုင်း " + (index + 1)
              : undefined
          }
        />
      )}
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
          <Button
            disabled={!reviewed || !hash || !canApprove || busy}
            onClick={() => void approve()}
          >
            ကျောင်းသားသင်ကြားမှု ဖွင့်မယ်
          </Button>
        </>
      )}
      {!canApprove && (
        <p role="alert">
          {skill === "grammar"
            ? "All existing Grammar recordings must have approved MP3s."
            : "Check the saved narration for unsupported symbols before approving."}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
