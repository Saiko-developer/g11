import { examSectionInstructions, sectionThreeItem } from "@/lib/examGrammarTopics";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Clock,
  Eye,
  EyeOff,
  FileCheck2,
  FileDown,
  Loader2,
  Lock,
  Pencil,
  RefreshCw,
  Sparkles,
} from "lucide-react";

import { useAuth } from "@/components/AuthGate";
import { useOnline } from "@/components/Offline";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useLearningRecords } from "@/lib/use-learning";
import { getLearning, putLearning } from "@/lib/offline-learning";
import { isSavedExam, rememberExam, type SavedExam } from "@/lib/offline-exams";
import { isExamPaperId, savedExamLink } from "@/lib/saved-exams";
import { StudentDetailWorkspace } from "@/components/StudentDetailWorkspace";
import { PaperSubmission } from "@/components/PaperSubmission";
import { Button } from "@/components/ui/button";
import { signInWithGoogle } from "@/components/RequireSignIn";
import type { ExamQuota } from "@/routes/api/mock-exam";
import { SYLLABUS, type SyllabusUnit } from "@/data/syllabus";
import { G11_SYLLABUS, type G11Unit } from "@/data/grade11/syllabus";
import { downloadExamPaper, type DownloadFormat } from "@/lib/examPrint";
import { AnswerKeyDialog } from "@/components/AnswerKeyDialog";
import { PaperEditor } from "@/components/PaperEditor";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const FORMATS: { f: DownloadFormat; label: string }[] = [
  { f: "pdf", label: "PDF (.pdf)" },
  { f: "doc", label: "Word (.doc)" },
  { f: "png", label: "Image (.png)" },
  { f: "jpeg", label: "Image (.jpg)" },
];
import type { ExamSection, MockExamPaper } from "@/lib/mockExam";
import { normalizeConfig, parseExamGrade } from "@/lib/examBlueprint";
import { grade12Units } from "@/data/grade12/syllabus";

export const Route = createFileRoute("/mock-exam/$unit")({
  head: ({ params }) => {
    const title = `Unit ${params.unit} Mock Exam — Sayar Owl Academy`;
    const description = `A Myanmar English mock exam for Unit ${params.unit} with a built-in timer, grading and downloadable papers.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:type", content: "article" },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  validateSearch: (
    s: Record<string, unknown>,
  ): { units?: string; sections?: string; count?: number; grade?: number; paperId?: string; origin?: "grade12" } => ({
    origin:s.origin==="grade12"?"grade12":undefined,
    paperId: typeof s.paperId === "string" && s.paperId ? s.paperId : undefined,
    grade: parseExamGrade(s.grade),
    units:
      typeof s.units === "string"
        ? s.units
        : typeof s.units === "number"
          ? String(s.units)
          : undefined,
    sections: typeof s.sections === "string" ? s.sections : undefined,
    count: Number(s.count) === 5 ? 5 : Number(s.count) === 10 ? 10 : undefined,
  }),
  component: MockExamPage,
});

function useUnitMeta(units: number[], grade = 10) {
  return useMemo(() => {
    if (grade === 12) {
      return {
        title:
          units.length > 1
            ? `Units ${units.join(", ")} Combined Exam`
            : (grade12Units.find(({ number }) => number === units[0])?.title ?? `Unit ${units[0]}`),
        topics: "", // Resolved server-side from the Grade 12 textbook syllabus.
      };
    }
    const source: (SyllabusUnit | G11Unit)[] =
      grade === 11
        ? G11_SYLLABUS.filter((n): n is G11Unit => n.type === "unit")
        : SYLLABUS.filter((n): n is SyllabusUnit => n.type === "unit");
    const nodes = units
      .map((u) => source.find((n) => n.number === u))
      .filter((n): n is SyllabusUnit | G11Unit => !!n);
    const title =
      units.length > 1
        ? `Units ${units.join(", ")} Combined Exam`
        : (nodes[0]?.title ?? `Unit ${units[0]}`);
    const topics = nodes
      .map(
        (n) =>
          `Unit ${n.number} (${n.title}) — ${n.skills.map((s) => `${s.label}: ${s.detail}`).join("; ")}`,
      )
      .join(" || ");
    return { title, topics };
  }, [units, grade]);
}

type ExamTimer = { seconds: number; startedAt?: number };

function MockExamPage() {
  const { unit } = Route.useParams();
  const { account, session, ready, sync } = useAuth();
  const online = useOnline();
  const userId = account?.id;
  const authorized = !!session;
  const latestAuth = useRef({ session, prepared: sync.prepared });
  latestAuth.current = { session, prepared: sync.prepared };
  const navigate = useNavigate();
  const search = Route.useSearch();
  const unitNumber = Number(unit);
  const config = useMemo(
    () =>
      normalizeConfig(
        {
          units: search.units,
          sections: search.sections,
          count: search.count,
          grade: search.origin==="grade12"?12:search.grade,
        },
        unitNumber,
      ),
    [search.units, search.sections, search.count, search.grade, search.origin, unitNumber],
  );
  const unitLabel =
    config.units.length > 1 ? `Units ${config.units.join(", ")}` : `Unit ${config.units[0]}`;
  const meta = useUnitMeta(config.units, config.grade ?? 10);

  const [loadedPaper, setPaper] = useState<MockExamPaper | null>(null);
  const [fullPaper, setFullPaper] = useState<MockExamPaper | null>(null);
  const [saved, setSaved] = useState<{ id: string; createdAt?: string } | null>(null);
  const [paperOwner, setPaperOwner] = useState<string | undefined>();
  const paper = userId && paperOwner === userId ? loadedPaper : null;
  const requestRef = useRef<AbortController | null>(null);
  const loaded = useRef<{ id: string; owner: string | undefined } | null>(null);
  const [loading, setLoading] = useState(true);
  const [openingSaved, setOpeningSaved] = useState(Boolean(search.paperId));
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const timer = useRef<ExamTimer | undefined>(undefined);
  const timerTouched = useRef(false);
  const [showAnswers, setShowAnswers] = useState(false);
  const [editing, setEditing] = useState(false);
  const [quota, setQuota] = useState<ExamQuota | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);

  const generate = useCallback(async (fresh = false) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const fromHistory = Boolean(search.paperId && !fresh);
    setLoading(true);
    setOpeningSaved(fromHistory);
    setNeedsSignIn(false);
    setError(null);
    setPaper(null);
    setFullPaper(null);
    setSaved(null);
    setShowAnswers(false);
    setKeyOpen(false);
    setEditing(false);
    setSubmitted(false);
    setGenAt(null);
    setRunning(false);
    timer.current = undefined;
    timerTouched.current = false;
    loaded.current = null;
    try {
      setQuota(null);
      if (userId && fromHistory && isExamPaperId(search.paperId)) {
        const cached = await getLearning<SavedExam>(userId, "paper", search.paperId).catch(() => undefined);
        if (controller.signal.aborted) return;
        if (isSavedExam(cached)) {
          setPaper(cached.paper);
          setPaperOwner(userId);
          setSeconds((cached.paper.durationMinutes ?? 120) * 60);
          setSaved({ id: search.paperId, createdAt: cached.created_at });
          loaded.current = { id: search.paperId, owner: userId };
          return;
        }
      }
      const { session, prepared } = latestAuth.current;
      if (!navigator.onLine || !session) {
        throw Error(fromHistory
          ? (prepared ? "This paper is unavailable on this device." : "This paper has not finished syncing.")
          : "New exam generation requires an online verified account.");
      }
      const headers = {
        "content-type": "application/json",
        authorization: `Bearer ${session.access_token}`,
      };
      const res = await fetch(fromHistory ? `/api/mock-exam?paperId=${encodeURIComponent(search.paperId ?? "")}` : "/api/mock-exam", {
        method: fromHistory ? "GET" : "POST",
        headers,
        signal: controller.signal,
        ...(fromHistory ? {} : { body: JSON.stringify({
          unit: config.units[0], unitTitle: meta.title, topics: meta.topics, fresh,
          units: config.units, sections: config.sections, count: config.count, grade: config.grade,
        }) }),
      });
      if (controller.signal.aborted) return;
      setNeedsSignIn(res.status === 401);
      const raw = (await res.json()) as {
        paper?: MockExamPaper;
        paperId?: string;
        createdAt?: string;
        quota?: ExamQuota;
        error?: string;
        answersUnlocked?: boolean;
      };
      if (controller.signal.aborted) return;
      if (raw.quota) setQuota(raw.quota);
      if (!res.ok || !raw.paper) throw Error(raw.error ?? "Could not open the exam paper");
      setPaper(raw.paper);
      setFullPaper(raw.answersUnlocked === true ? raw.paper : null);
      setPaperOwner(userId);
      setSeconds((raw.paper.durationMinutes ?? 120) * 60);
      if (!fromHistory) {
        timer.current = { seconds: (raw.paper.durationMinutes ?? 120) * 60, startedAt: Date.now() };
        timerTouched.current = true;
        setRunning(true);
      }
      if (isExamPaperId(raw.paperId)) {
        if (userId) {
          await rememberExam(userId, raw.paperId, raw.paper, raw.createdAt).catch(() => {});
          if (timer.current && !fromHistory) {
            void putLearning(userId, "draft", "exam-timer:" + raw.paperId, timer.current).catch(() => {});
          }
        }
        if (controller.signal.aborted) return;
        loaded.current = { id: raw.paperId, owner: userId };
        setSaved({ id: raw.paperId, createdAt: raw.createdAt });
        if (!fromHistory || !search.units) {
          const link=savedExamLink({
            id: raw.paperId, unit: raw.paper.units?.[0] ?? config.units[0],
            grade: raw.paper.grade, configKey: raw.paper.configKey,
          });
          void navigate({...link,search:{...link.search,origin:search.origin},replace:true});
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [search.paperId, search.units, search.origin, config, meta.title, meta.topics, userId, navigate]);

  useEffect(() => {
    if (!ready) return;
    if (loaded.current && loaded.current.id === search.paperId && loaded.current.owner === userId) return;
    if (userId && (search.paperId || authorized || !navigator.onLine)) void generate();
    else {
      setPaper(null);
      setSaved(null);
      setNeedsSignIn(true);
      setError("Please sign in to open an exam paper.");
      setLoading(false);
    }
    return () => requestRef.current?.abort();
  }, [generate, ready, search.paperId, userId, authorized || !!search.paperId]);

  useEffect(() => () => requestRef.current?.abort(), []);

  const timerKey = saved ? "exam-timer:" + saved.id : undefined;
  const remainingTime = (value: ExamTimer) => Math.max(0, value.seconds -
    (value.startedAt ? Math.max(0, Math.floor((Date.now() - value.startedAt) / 1000)) : 0));

  useEffect(() => {
    if (!userId || !timerKey || timerTouched.current) return;
    let active = true;
    void getLearning<ExamTimer>(userId, "draft", timerKey).then((value) => {
      if (!active || timerTouched.current || !value || !Number.isFinite(value.seconds) ||
          (value.startedAt !== undefined && !Number.isFinite(value.startedAt))) return;
      timer.current = value;
      const left = remainingTime(value);
      setSeconds(left);
      setRunning(!!value.startedAt && left > 0);
    }).catch(() => {});
    return () => { active = false; };
  }, [userId, timerKey]);

  useEffect(() => {
    if (!running) return;
    const interval = window.setInterval(() => {
      if (!timer.current) return;
      const left = remainingTime(timer.current);
      setSeconds(left);
      if (left === 0) setRunning(false);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [running]);

  function toggleTimer() {
    const left = running && timer.current ? remainingTime(timer.current) : seconds;
    const next = { seconds: left, startedAt: running ? undefined : Date.now() };
    timerTouched.current = true;
    timer.current = next;
    setSeconds(left);
    setRunning(!running && left > 0);
    if (timerKey && userId) void putLearning(userId, "draft", timerKey, next).catch(() => {});
  }

  const savedQuota = useQuery({
    queryKey: ["exam-quota", userId],
    enabled: !!saved && !!session && online && quota === null,
    staleTime: 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc("exam_quota").abortSignal(signal);
      if (error) throw error;
      return data as unknown as ExamQuota;
    },
  });
  const currentQuota = quota ?? savedQuota.data;
  const limitReached = !!currentQuota && currentQuota.limit >= 0 &&
    currentQuota.used >= currentQuota.limit && (currentQuota.extra ?? 0) <= 0;

  // Staff entitlements are derived from the current online server authorization.
  const isStaff = online && authorized && !!currentQuota &&
    (currentQuota.limit < 0 || currentQuota.role === "teacher" || currentQuota.role === "admin");
  const { records: results } = useLearningRecords<{ paper_id?: string }>(userId, "result");
  const storeKey = paper && saved && userId ? `mockexam:${userId}:${saved.id}` : null;
  const [genAt, setGenAt] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!paper) return;
    const createdAt = Date.parse(saved?.createdAt ?? "");
    setGenAt(Number.isFinite(createdAt) ? createdAt : Date.now());
    try {
      if (storeKey && localStorage.getItem(`${storeKey}:done`) === "1") setSubmitted(true);
    } catch {
      // The account's attempt history still unlocks answers when local storage is unavailable.
    }
  }, [paper, saved?.createdAt, storeKey]);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const markSubmitted = useCallback(() => {
    setSubmitted(true);
    try {
      if (storeKey) localStorage.setItem(`${storeKey}:done`, "1");
    } catch {
      // The current attempt still unlocks answers.
    }
  }, [storeKey]);
  // Students: key unlocks at half the exam duration (or once they submit); staff: immediately.
  const halfMs = ((paper?.durationMinutes ?? 60) * 60 * 1000) / 2;
  const remainingMs = genAt ? Math.max(0, genAt + halfMs - now) : halfMs;
  const previouslySubmitted = submitted || (!!saved && results.some(({ data }) => data.paper_id === saved.id));
  const keyUnlocked = online && authorized && (isStaff || previouslySubmitted || remainingMs === 0);
  const loadFullPaper = useCallback(async (signal?: AbortSignal) => {
    if (!session || !navigator.onLine) throw Error("Answer keys and grading require internet.");
    if (fullPaper) return fullPaper;
    if (!saved?.id) throw Error("This paper is unavailable.");
    const res = await fetch(`/api/mock-exam?paperId=${encodeURIComponent(saved.id)}`, {
      headers: { Authorization: `Bearer ${session.access_token}` }, signal,
    });
    const raw = await res.json() as { paper?: MockExamPaper; quota?: ExamQuota; error?: string; answersUnlocked?: boolean };
    if (!res.ok || !raw.paper) throw Error(raw.error ?? "Could not load the online exam.");
    if (raw.answersUnlocked !== true) throw Error("Answer keys unlock after a successful submission or half the exam duration.");
    if (!signal?.aborted) {
      setFullPaper(raw.paper);
      if (raw.quota) setQuota(raw.quota);
    }
    return raw.paper;
  }, [session, fullPaper, saved?.id]);
  const openAnswers = async (dialog: boolean) => {
    try {
      await loadFullPaper();
      if (dialog) setKeyOpen(true);
      else setShowAnswers((value) => !value);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not load answers.");
    }
  };
  const [keyOpen, setKeyOpen] = useState(false);
  const keyWait = `${String(Math.floor(remainingMs / 60000)).padStart(2, "0")}:${String(Math.floor((remainingMs % 60000) / 1000)).padStart(2, "0")}`;
  const canShowAnswers = online && authorized && (isStaff || previouslySubmitted);

  const clock = `${String(Math.floor(seconds / 3600)).padStart(2, "0")}:${String(
    Math.floor((seconds % 3600) / 60),
  ).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <StudentDetailWorkspace grade={paper?.grade??config.grade??10} tab="exam" popup={false}><main className="min-w-0 space-y-3">
        <button
          type="button"
          aria-label="Return to exam page"
          onClick={() => {if(search.origin==="grade12")void navigate({to:"/grade-12",search:{area:"exam"}});else void navigate({ to: "/exam-builder", search: { grade: config.grade } });}}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>

        <header className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Grade {config.grade ?? 10} · {unitLabel} · Sayar Owl exam
            </p>
            <h1 className="text-2xl font-bold tracking-tight md:text-3xl">
              {paper?.title ?? meta.title}
            </h1>
            {paper && (
              <p className="mt-1 text-sm text-muted-foreground">
                {paper.sections.length} sections · {paper.totalMarks} marks ·{" "}
                {paper.durationMinutes} minutes
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 font-mono text-sm ${
                seconds === 0 && paper ? "border-destructive text-destructive" : "border-border"
              }`}
            >
              <Clock className="h-4 w-4" /> {clock}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={toggleTimer}
              disabled={!paper}
            >
              {running ? "Pause" : "Start"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void generate(true)}
              disabled={!online || !authorized || loading || limitReached}
            >
              <RefreshCw className="h-4 w-4" /> New paper
            </Button>
            {quota && (
              <span className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground">
                {quota.limit < 0
                  ? "Admin · အကန့်အသတ်မရှိ"
                  : `${quota.role === "teacher" ? "ဆရာ" : "ကျောင်းသား"} · ယနေ့ အခမဲ့ ကျန် ${Math.max(0, quota.limit - quota.used)}/${quota.limit} ကြိမ်${(quota as { extra?: number }).extra ? ` · Extra ${(quota as { extra?: number }).extra}` : ""}`}
              </span>
            )}
            {isStaff && paper && (
              <Button
                variant={editing ? "default" : "outline"}
                size="sm"
                onClick={() => setEditing((v) => !v)}
              >
                <Pencil className="h-4 w-4" /> {editing ? "ပြင်ပြီးပါပြီ" : "Edit Paper"}
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" disabled={!paper}>
                  <FileDown className="h-4 w-4" /> Download Paper
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {FORMATS.map(({ f, label }) => (
                  <DropdownMenuItem key={f} onSelect={() => paper && downloadExamPaper(paper, f)}>
                    {label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              variant="outline"
              size="sm"
              className="border-primary/50 text-primary hover:bg-primary/10 hover:text-primary"
              disabled={!paper || !keyUnlocked}
              title={
                keyUnlocked
                  ? undefined
                  : "စာမေးပွဲချိန်၏ ထက်ဝက်ပြည့်မှ (သို့) အဖြေလွှာတင်ပြီးမှ ဖွင့်ပါမည်"
              }
              onClick={() => void openAnswers(true)}
            >
              {keyUnlocked ? <FileCheck2 className="h-4 w-4" /> : <Lock className="h-4 w-4" />} View
              Answer Key
              {!keyUnlocked && paper && <span className="font-mono text-xs">({keyWait})</span>}
            </Button>
            <AnswerKeyDialog
              paper={keyUnlocked ? fullPaper : null}
              open={keyOpen && keyUnlocked}
              onOpenChange={setKeyOpen}
            />
          </div>
        </header>

        {loading && (
          <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            {openingSaved
              ? "Opening your saved exam paper…"
              : `Sayar Owl is writing your ${unitLabel} exam paper. This can take up to a minute.`}
          </div>
        )}

        {error && needsSignIn && (
          <div className="mt-8 rounded-2xl border border-border bg-card p-6 text-center text-sm">
            <p className="font-semibold">စာမေးပွဲဖြေရန် အရင် Sign in ဝင်ပါ</p>
            <p className="mt-1 text-muted-foreground">
              Please sign in to open or generate your mock exam paper.
            </p>
            <Button
              className="mt-3"
              size="sm"
              onClick={() => void signInWithGoogle(window.location.href)}
            >
              Google ဖြင့် ဝင်ရန်
            </Button>
          </div>
        )}

        {error && !needsSignIn && (
          <div className="mt-8 rounded-2xl border border-destructive/40 bg-destructive/10 p-6 text-sm">
            <p className="font-semibold">{openingSaved ? "Could not reopen the paper." : "Could not generate the paper."}</p>
            <p className="mt-1 text-muted-foreground">{error}</p>
            <Button
              className="mt-3"
              size="sm"
              onClick={() => void generate()}
              disabled={!search.paperId && limitReached}
            >
              {search.paperId && !openingSaved ? "Reopen previous paper" : "Try again"}
            </Button>
          </div>
        )}

        {paper && userId && (
          <>
            <PaperSubmission key={`${userId}:${saved?.id ?? "current"}`} paper={paper} paperId={saved?.id}
              userId={userId} unit={paper.units?.[0] ?? unitNumber} onGraded={markSubmitted}
              offlineDrafts canSubmit={online && authorized} loadFullPaper={loadFullPaper} />
            {!online && <p className="mt-4 text-sm text-muted-foreground">Connect to the internet for answer keys and grading.</p>}
            <div className="mt-6 flex justify-end">
              {canShowAnswers ? (
                <Button variant="ghost" size="sm" onClick={() => void openAnswers(false)}>
                  {showAnswers ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  {showAnswers ? "Hide answer key" : "Show answer key"}
                </Button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Lock className="h-3.5 w-3.5" /> အဖြေလွှာ တင်ပြီး စစ်ဆေးပြီးမှ အဖြေကြည့်နိုင်ပါမည်
                </span>
              )}
            </div>
            {editing && isStaff ? (
              <PaperEditor paper={fullPaper ?? paper} onChange={(next) => { setFullPaper(next); setPaper(next); }} />
            ) : (
              <div className="mt-2 space-y-6">
                {(showAnswers && canShowAnswers && fullPaper ? fullPaper : paper).sections.map((section) => (
                  <SectionCard key={section.id} section={section} showAnswers={showAnswers && canShowAnswers} />
                ))}
              </div>
            )}
          </>
        )}
      </main></StudentDetailWorkspace>
    </div>
  );
}

function Answer({ show, children }: { show: boolean; children: React.ReactNode }) {
  if (!show) return null;
  return (
    <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary">
      {children}
    </span>
  );
}

export function SectionCard({
  section,
  showAnswers,
}: {
  section: ExamSection;
  showAnswers: boolean;
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-border/70 pb-3">
        <h2 className="text-base font-bold tracking-tight">
          <span className="mr-2 text-primary">Section {section.id}.</span>
          {section.title}
        </h2>
        <span className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {section.marks} marks
        </span>
      </header>
      <p className="mb-4 text-sm italic text-muted-foreground">{examSectionInstructions(section)}</p>
      <SectionBody section={section} showAnswers={showAnswers} />
    </section>
  );
}

function Sentence({ text, underline }: { text: string; underline?: string }) {
  const index = underline ? text.indexOf(underline) : -1;
  return index < 0 ? (
    <>{text}</>
  ) : (
    <>
      {text.slice(0, index)}
      <u>{underline}</u>
      {text.slice(index + underline!.length)}
    </>
  );
}
function PassageText({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(\*\*.+?\*\*)/g)
        .map((part, i) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <strong key={i}>{part.slice(2, -2)}</strong>
          ) : (
            part
          ),
        )}
    </>
  );
}
function SectionBody({ section, showAnswers }: { section: ExamSection; showAnswers: boolean }) {
  switch (section.type) {
    case "fill":
      return (
        <ol className="space-y-2 text-sm">
          {section.items.map((i) => (
            <li key={i.number}>
              {i.number}. {i.sentence}
              {i.hint && <span className="text-muted-foreground"> ({i.hint}…)</span>}
              <Answer show={showAnswers}>{i.answer}</Answer>
            </li>
          ))}
        </ol>
      );
    case "mcq":
      return (
        <ol className="space-y-3 text-sm">
          {section.items.map((i) => (
            <li key={i.number}>
              <p>
                {i.number}. {i.sentence}
                <Answer show={showAnswers}>{i.answer}</Answer>
              </p>
              <p className="mt-1 flex flex-wrap gap-4 text-muted-foreground">
                {i.options.map((o) => (
                  <span key={o.label}>
                    ({o.label}) {o.text}
                  </span>
                ))}
              </p>
            </li>
          ))}
        </ol>
      );
    case "transformation":
      return (
        <ol className="space-y-2 text-sm">
          {section.items.map((item) => section.id === "III" ? sectionThreeItem(item) : item).map((i) => (
            <li key={i.number}>
              {i.number}. <Sentence text={i.sentence} underline={i.underline} />{" "}
              <span className="font-medium text-primary">[{i.instruction}]</span>
              <Answer show={showAnswers}>{i.answer}</Answer>
            </li>
          ))}
        </ol>
      );
    case "poetry":
      return (
        <div className="space-y-4 text-sm">
          <p className="font-semibold">{section.poemTitle}</p>
          <div>
            <p className="mb-1 text-xs font-bold uppercase tracking-[0.14em] text-primary">
              Part A (5 marks)
            </p>
            <ol className="space-y-1.5 whitespace-pre-line">
              {section.partA.map((i) => (
                <li key={i.number}>
                  {i.number}. {i.sentence}
                  <Answer show={showAnswers}>{i.answer}</Answer>
                </li>
              ))}
            </ol>
          </div>
          <QaList title="Part B (5 marks)" items={section.partB} showAnswers={showAnswers} />
        </div>
      );
    case "passage":
      return (
        <div className="space-y-4 text-sm">
          <p className="rounded-xl bg-secondary/50 p-4 leading-relaxed">
            <PassageText text={section.passage} />
          </p>
          <div>
            <p className="mb-1 text-xs font-bold uppercase tracking-[0.14em] text-primary">
              Part A (5 marks)
            </p>
            <ol className="space-y-1.5">
              {section.partA.map((i) => (
                <li key={i.number}>
                  {i.number}. {i.sentence}
                  <Answer show={showAnswers}>{i.answer}</Answer>
                </li>
              ))}
            </ol>
          </div>
          <QaList title="Part B (5 marks)" items={section.partB} showAnswers={showAnswers} />
        </div>
      );
    case "passage_extended":
      return (
        <div className="space-y-4 text-sm">
          <p className="rounded-xl bg-secondary/50 p-4 leading-relaxed">
            <PassageText text={section.passage} />
          </p>
          <div>
            <p className="mb-1 text-xs font-bold uppercase tracking-[0.14em] text-primary">
              Part A (5 marks) — match each definition with a boldfaced word. There is an extra.
            </p>
            <ol className="space-y-1.5">
              {section.definitions.map((d) => (
                <li key={d.number}>
                  {d.number}. {d.definition}
                  <Answer show={showAnswers}>{d.answer}</Answer>
                </li>
              ))}
            </ol>
          </div>
          <QaList title="Part B (10 marks)" items={section.partB} showAnswers={showAnswers} />
        </div>
      );
    case "functional":
      return (
        <div className="space-y-4 text-sm">
          <Bank title="Word bank" words={section.wordBank} />
          <div>
            <p className="mb-1 text-xs font-bold uppercase tracking-[0.14em] text-primary">
              Part A (5 marks)
            </p>
            <ol className="space-y-1.5">
              {section.dialogue.map((t) => (
                <li key={t.number}>
                  <span className="font-medium">{t.speaker}:</span> {t.text}
                  {t.answer && <Answer show={showAnswers}>{t.answer}</Answer>}
                </li>
              ))}
            </ol>
          </div>
          <Bank title="Phrase bank" words={section.phraseBank} />
          <QaList title="Part B (5 marks)" items={section.matches} showAnswers={showAnswers} />
        </div>
      );
    case "writing":
      return (
        <div className="space-y-2 text-sm">
          <ol className="space-y-2">
            {section.prompts.map((p, i) => (
              <li key={i} className="rounded-lg bg-secondary/50 p-3">
                {i > 0 && section.id === "VIII" && (
                  <p className="mb-3 text-center font-bold">(OR)</p>
                )}
                {section.id !== "VIII" && `(${String.fromCharCode(97 + i)}) `}
                {p}
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted-foreground">Maximum {section.maxWords} words.</p>
        </div>
      );
    default:
      return null;
  }
}

function Bank({ title, words }: { title: string; words: string[] }) {
  return (
    <div className="rounded-xl border border-dashed border-primary/40 p-3">
      <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.14em] text-primary">{title}</p>
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        {words.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </p>
    </div>
  );
}

function QaList({
  title,
  items,
  showAnswers,
}: {
  title: string;
  items: { number: number; question: string; answer: string }[];
  showAnswers: boolean;
}) {
  return (
    <div>
      <p className="mb-1 text-xs font-bold uppercase tracking-[0.14em] text-primary">{title}</p>
      <ol className="space-y-2 whitespace-pre-line">
        {items.map((q) => (
          <li key={q.number}>
            {q.number}. {q.question}
            {showAnswers && (
              <span className="mt-0.5 flex items-start gap-1.5 text-xs text-primary">
                <Sparkles className="mt-0.5 h-3 w-3 shrink-0" />
                {q.answer}
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
