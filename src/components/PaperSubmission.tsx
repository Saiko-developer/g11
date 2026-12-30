import { getLearning, putLearning } from "@/lib/offline-learning";
import { cloudLearningSaved } from "@/lib/learning-sync";
import {recordMistake} from "@/components/grade12/MistakeNotebook";
import { RequireSignIn } from "@/components/RequireSignIn";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, History, Loader2, Trash2, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import type { MockExamPaper } from "@/lib/mockExam";
import type { GradeItem, GradeResult } from "@/routes/api/grade-exam";
import { PhotoGallery } from "@/components/PhotoGallery";
import { WritingEvalCards } from "@/components/WritingEvalCards";

/** Shrink a photo in the browser so uploads stay small on mobile data. */
async function compressImage(file: File, maxSide = 1600, quality = 0.7): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("Could not read photo"));
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Row = {
  id: string;
  created_at: string;
  score: number | null;
  total_marks: number | null;
  result: GradeResult | null;
  image_paths: string[] | null;
};
type Props = {
  paper: MockExamPaper; paperId?: string; userId: string; unit: number; onGraded?: () => void;
  offlineDrafts?: boolean; canSubmit?: boolean; loadFullPaper?: (signal: AbortSignal) => Promise<MockExamPaper>;
};
type GradedAttempt = { id: string; result: GradeResult; pages: string[] };

async function saveAttempt(attempt: GradedAttempt, { userId, unit, paper, paperId }: Props) {
  const paths: string[] = [];
  for (const [index, image] of attempt.pages.entries()) {
    const blob = await (await fetch(image)).blob();
    const path = `${userId}/exam-attempt-${attempt.id}-p${index + 1}.jpg`;
    const { error } = await supabase.storage.from("exam-photos").upload(path, blob, { contentType: "image/jpeg" });
    // A retry may find this exact file already written by the previous request for this attempt.
    const existing = error && (("statusCode" in error && String(error.statusCode) === "409") ||
      ("code" in error && error.code === "ResourceAlreadyExists"));
    if (error && !existing) throw error;
    paths.push(path);
  }
  const { error } = await supabase.from("exam_submissions").upsert({
    id: attempt.id,
    user_id: userId,
    unit,
    paper_title: paper.title,
    score: attempt.result.score,
    total_marks: attempt.result.totalMarks,
    result: { ...attempt.result, ...(paperId && { examPaperId: paperId }) } as never,
    page_count: paths.length,
    image_paths: paths,
  }, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw error;
  cloudLearningSaved();
}

function PaperSubmissionInner(props: Props) {
  const { paper, paperId, userId, onGraded, canSubmit = true, loadFullPaper } = props;
  const draftId = props.offlineDrafts && paperId ? "exam-photos:" + paperId : undefined;
  const draftEdited = useRef(false);
  const [pages, setPages] = useState<string[]>([]);
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GradeResult | null>(null);
  const [finished, setFinished] = useState(false);
  const [pendingSave, setPendingSave] = useState<GradedAttempt | null>(null);
  const [history, setHistory] = useState<Row[]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [historyLimit, setHistoryLimit] = useState(10);
  const [hasMore, setHasMore] = useState(false);
  const request = useRef<AbortController | null>(null);
  const signedPhotos = useRef(0);

  const loadHistory = useCallback(async (signal?: AbortSignal) => {
    if (!paperId || !canSubmit) return;
    try {
      let query = supabase.from("exam_submissions")
        .select("id,created_at,score,total_marks,result,image_paths")
        .eq("user_id", userId)
        .eq("result->>examPaperId", paperId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(0, historyLimit);
      if (signal) query = query.abortSignal(signal);
      const { data, error } = await query;
      if (signal?.aborted) return;
      if (error) throw error;
      setHistory(data.slice(0, historyLimit) as unknown as Row[]);
      setHasMore(data.length > historyLimit);
      setHistoryError(false);
      if (data.length) onGraded?.();
    } catch {
      if (!signal?.aborted) setHistoryError(true);
    }
  }, [paperId, userId, historyLimit, onGraded, canSubmit]);

  useEffect(() => {
    const controller = new AbortController();
    void loadHistory(controller.signal);
    return () => controller.abort();
  }, [loadHistory]);

  useEffect(() => () => {
    request.current?.abort();
    signedPhotos.current += 1;
  }, []);

  useEffect(() => {
    if (!draftId) return;
    let active = true;
    void getLearning<string[]>(userId, "draft", draftId).then((saved) => {
      if (active && !draftEdited.current && Array.isArray(saved)) {
        setPages(saved.filter((image) => typeof image === "string" && image.startsWith("data:image/jpeg;base64,")).slice(0, 6));
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [draftId, userId]);

  async function persistPages(next: string[]) {
    draftEdited.current = true;
    setPages(next);
    if (draftId) {
      try { await putLearning(userId, "draft", draftId, next); }
      catch { setError("The browser could not save this photo draft. Keep this tab open to submit it."); }
    }
  }

  async function openHistory(attempt: Row) {
    const selection = ++signedPhotos.current;
    setResult(attempt.result);
    setPhotos([]);
    const paths = attempt.image_paths ?? [];
    if (!paths.length) return;
    const { data, error } = await supabase.storage.from("exam-photos").createSignedUrls(paths, 3600);
    if (selection !== signedPhotos.current) return;
    if (error) {
      setError("Could not open the saved photos. Try opening the attempt again.");
      return;
    }
    setPhotos((data ?? []).flatMap(({ signedUrl }) => signedUrl ? [signedUrl] : []));
  }

  async function addFiles(files: FileList | null) {
    if (!files || busy || adding || finished || request.current) return;
    const remaining = 6 - pages.length;
    const selected = Array.from(files).slice(0, remaining);
    if (!selected.length) return;
    setAdding(true);
    setError(null);
    try {
      const next = await Promise.all(selected.map((file) => compressImage(file)));
      await persistPages([...pages, ...next].slice(0, 6));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read photo");
    } finally {
      setAdding(false);
    }
  }

  async function submit() {
    if (!canSubmit || request.current || adding || (finished && !pendingSave) || (!pendingSave && !pages.length)) return;
    const controller = new AbortController();
    request.current = controller;
    signedPhotos.current += 1;
    setBusy(true);
    setError(null);
    let attempt = pendingSave;
    try {
      if (!attempt) {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user.id !== userId) throw Error("Please sign in again.");
        const res = await fetch("/api/grade-exam", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${data.session.access_token}` },
          body: JSON.stringify({
            ...(paperId ? { paperId } : { paper: loadFullPaper ? await loadFullPaper(controller.signal) : paper }),
            images: pages,
          }),
          signal: controller.signal,
        });
        const result = (await res.json()) as GradeResult & { error?: string };
        if (controller.signal.aborted) return;
        if (!res.ok) throw Error(result.error ?? "Marking failed");
        attempt = { id: crypto.randomUUID(), result, pages };
        setPendingSave(attempt);
        setResult(result);
        setPhotos(pages);
        setFinished(true);
        setPages([]);
        if(paper.grade===12){for(const item of result.items??[]){if(!["wrong","correct"].includes(item.status)||/^(VIII|IX)(?:\b|[-.])/i.test(item.section)||!item.studentAnswer?.trim()||!item.correctAnswer?.trim()||!item.question?.trim())continue;recordMistake(userId,{id:JSON.stringify(["exam",paperId??paper.title,item.section,item.number,item.question]),topic:"Section "+item.section,category:"exam",text:item.question,answer:item.correctAnswer,source:paper.title,instruction:"Review the answer from your graded exam.",hint:item.explanation??""},item.studentAnswer,item.status==="correct");}}
        onGraded?.();
      }
      await saveAttempt(attempt, props);
      if (controller.signal.aborted) return;
      setPendingSave(null);
      await persistPages([]);
      void loadHistory(controller.signal);
    } catch (err) {
      if (!controller.signal.aborted) setError(attempt
        ? "Your paper was graded, but the photos or result could not be saved. Retry saving to keep this result."
        : err instanceof Error ? err.message : "Marking failed. Try again with the same photos.");
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function startAnother() {
    signedPhotos.current += 1;
    setFinished(false);
    setPages([]);
    setResult(null);
    setPhotos([]);
    setError(null);
  }

  const fileControlsDisabled = busy || adding || pages.length >= 6;
  return (
    <section className="mt-8 rounded-2xl border-2 border-primary/30 bg-card p-5">
      <h2 className="text-lg font-bold">စာရွက်ပေါ် ရေးဖြေပြီး ဓာတ်ပုံတင်ရန်</h2>
      {!finished && (
        <>
          <p className="mt-1 text-sm text-muted-foreground">
            Download Paper ဖြင့် မေးခွန်းလွှာ ယူပါ → စာရွက်ပေါ် ရေးဖြေပါ → စာမျက်နှာတစ်ခုချင်း ဓာတ်ပုံရိုက်တင်ပါ (အများဆုံး ၆ ပုံ)။
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <label className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus-within:ring-2 focus-within:ring-ring sm:flex-none">
              <Camera className="h-4 w-4" /> ဓာတ်ပုံရိုက်ရန်
              <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={fileControlsDisabled}
                onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
            </label>
            <label className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border border-input px-3 py-2 text-sm font-medium focus-within:ring-2 focus-within:ring-ring sm:flex-none">
              <Upload className="h-4 w-4" /> Gallery မှ ရွေးရန်
              <input type="file" accept="image/*" multiple className="sr-only" disabled={fileControlsDisabled}
                onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
            </label>
          </div>
          {adding && <p role="status" className="mt-2 text-sm text-muted-foreground">Preparing photos…</p>}
          {pages.length > 0 && (
            <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
              {pages.map((src, index) => (
                <div key={index} className="relative">
                  <img src={src} alt={`Page ${index + 1}`} className="aspect-[3/4] w-full rounded-md border border-border object-cover" />
                  <span className="absolute left-1 top-1 rounded bg-background/90 px-1 text-xs">{index + 1}</span>
                  <button type="button" aria-label={`Remove page ${index + 1}`} disabled={busy || adding}
                    onClick={() => void persistPages(pages.filter((_, i) => i !== index))}
                    className="absolute right-1 top-1 rounded bg-background/90 p-1.5">
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {!finished || pendingSave ? (
        <Button className="mt-4" onClick={() => void submit()} disabled={!canSubmit || busy || adding || (!pendingSave && !pages.length)}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {pendingSave ? busy ? "Saving attempt…" : "Retry saving attempt"
            : busy ? "ဆရာအိုင် စစ်ဆေးနေပါတယ်…" : "ဆရာအိုင့်ကို စစ်ခိုင်းမယ်"}
        </Button>
      ) : (
        <Button className="mt-4" onClick={startAnother} disabled={busy}>Submit another attempt</Button>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}

      {result && photos.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-semibold">တင်ခဲ့သော လက်ရေးဓာတ်ပုံများ</p>
          <PhotoGallery photos={photos} />
        </div>
      )}
      {result && <ResultView r={result} />}

      {(history.length > 0 || historyError) && (
        <div className="mt-6 border-t border-border pt-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><History className="h-4 w-4" /> Attempts for this paper</h3>
          {historyError && (
            <Button variant="outline" size="sm" onClick={() => void loadHistory()}>Retry loading attempts</Button>
          )}
          <ul className="mt-2 space-y-1 text-sm">
            {history.map((attempt) => (
              <li key={attempt.id}>
                <button type="button" className="w-full rounded px-2 py-1 text-left hover:bg-muted" disabled={busy || !!pendingSave}
                  onClick={() => void openHistory(attempt)}>
                  {new Date(attempt.created_at).toLocaleString()} — <b>{attempt.score ?? "?"} / {attempt.total_marks ?? "?"}</b>
                </button>
              </li>
            ))}
          </ul>
          {hasMore && (
            <Button variant="ghost" size="sm" onClick={() => setHistoryLimit((value) => value + 10)}>Show more attempts</Button>
          )}
        </div>
      )}
    </section>
  );
}

export function ResultView({ r: raw, score, total }: { r: GradeResult | null | undefined; score?: number | null; total?: number | null }) {
  const r = (raw ?? {}) as Partial<GradeResult> & { mistakes?: GradeResult["mistakes"] };
  const s = r.score ?? score;
  const t = r.totalMarks ?? total;
  const empty = !r.overallFeedback && !r.sections?.length && !r.mistakes?.length && !r.writingFeedback;
  return (
    <div className="mt-6 space-y-4 rounded-xl bg-muted/40 p-4 text-sm">
      <p className="text-2xl font-bold text-primary">{s ?? "—"} / {t ?? "—"}</p>
      {r.overallFeedback && <p>{r.overallFeedback}</p>}
      {empty && <p className="text-muted-foreground">ဤမှတ်တမ်းအတွက် ဆရာအိုင်၏ အသေးစိတ် စစ်ဆေးချက် မရှိပါ။</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {r.sections?.map((s) => (
          <div key={s.id} className="rounded-md border border-border bg-card p-2">
            <b>Section {s.id}</b> — {s.score}/{s.marks}
            <p className="text-muted-foreground">{s.feedback}</p>
          </div>
        ))}
      </div>
      {r.items && r.items.length > 0 && <ItemsBreakdown items={r.items} />}
      {!r.items?.length && r.mistakes && r.mistakes.length > 0 && (
        <div>
          <h4 className="font-semibold">အမှားပြင်ဆင်ချက်များ</h4>
          <ul className="mt-1 space-y-2">
            {r.mistakes!.map((m, i) => (
              <li key={i} className="rounded-md border border-border bg-card p-2">
                <p><b>{m.question}</b></p>
                <p className="text-destructive">✗ {m.studentAnswer}</p>
                <p className="text-primary">✓ {m.correctAnswer}</p>
                <p className="text-muted-foreground">{m.explanation}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {r.writing && r.writing.length > 0 && <WritingEvalCards evals={r.writing} />}
      {r.writingFeedback && <div><h4 className="font-semibold">Writing အကြံပြုချက်</h4><p>{r.writingFeedback}</p></div>}
      {r.unreadable && <p className="text-muted-foreground">⚠ {r.unreadable}</p>}
    </div>
  );
}

export function PaperSubmission(props: Props) {
  if (props.offlineDrafts) return <PaperSubmissionInner {...props} />;
  return <RequireSignIn><PaperSubmissionInner {...props} /></RequireSignIn>;
}

type Filter = "all" | "wrong" | "correct";

function ItemsBreakdown({ items }: { items: GradeItem[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const counts = {
    all: items.length,
    wrong: items.filter((i) => i.status !== "correct").length,
    correct: items.filter((i) => i.status === "correct").length,
  };
  const shown = items.filter((i) =>
    filter === "all" ? true : filter === "correct" ? i.status === "correct" : i.status !== "correct",
  );
  const tabs: { id: Filter; label: string }[] = [
    { id: "all", label: `အားလုံး (${counts.all})` },
    { id: "wrong", label: `အမှား / တစ်ဝက် (${counts.wrong})` },
    { id: "correct", label: `အမှန် (${counts.correct})` },
  ];
  const style = {
    correct: { box: "border-primary/40", mark: "✓", text: "text-primary", label: "မှန်" },
    partial: { box: "border-accent", mark: "½", text: "text-accent-foreground", label: "တစ်ဝက်" },
    wrong: { box: "border-destructive/50", mark: "✗", text: "text-destructive", label: "မှား" },
  } as const;
  return (
    <div>
      <h4 className="font-semibold">မေးခွန်းတစ်ခုချင်း စစ်ဆေးချက်</h4>
      <div className="mt-2 flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Button key={t.id} size="sm" variant={filter === t.id ? "default" : "outline"} onClick={() => setFilter(t.id)}>
            {t.label}
          </Button>
        ))}
      </div>
      <ul className="mt-3 space-y-2">
        {shown.map((m, i) => {
          const s = style[m.status] ?? style.wrong;
          return (
            <li key={i} className={`rounded-md border-2 bg-card p-3 ${s.box}`}>
              <div className="flex items-start justify-between gap-2">
                <p><b>Section {m.section} · {m.number}.</b> {m.question}</p>
                <span className={`shrink-0 rounded bg-muted px-2 py-0.5 text-xs font-bold ${s.text}`}>
                  {s.mark} {s.label} · {m.awarded}/{m.marks}
                </span>
              </div>
              <p className="mt-1"><span className="text-muted-foreground">သင့်အဖြေ: </span><span className={s.text}>{m.studentAnswer}</span></p>
              {m.status !== "correct" && (
                <p><span className="text-muted-foreground">အဖြေမှန်: </span><span className="text-primary">{m.correctAnswer}</span></p>
              )}
              {m.explanation && <p className="mt-1 text-muted-foreground">{m.explanation}</p>}
            </li>
          );
        })}
        {shown.length === 0 && <p className="text-muted-foreground">ဤအမျိုးအစားတွင် မေးခွန်း မရှိပါ။</p>}
      </ul>
    </div>
  );
}
