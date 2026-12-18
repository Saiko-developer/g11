import { readAudioResponse } from "@/lib/permanent-audio/response";
import { Plus, Sparkles } from "lucide-react";
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MAX_TEACHING_SCRIPT_CHARS, MAX_TEACHING_SPLIT_PARTS } from "@/lib/permanent-audio/types";
import {
  canDraftSupplementalTeachingClips,
  TEACHING_MODEL_CHOICES, type TeachingModelChoice, estimatedTeachingSeconds,
  GEMINI_TEACHING_CLIP_MAX,
  isValidTeachingClip,
  TEACHING_CLIP_MAX,
} from "@/lib/classroom/teaching-script";
import type { TeachingGrade, TeachingSkill } from "@/lib/classroom/curriculum-catalog";
import { lessonClipCount, spokenStepAt, type ReadingLesson } from "@/lib/classroom/types";

type ScriptClip = {
  id: string;
  source: "classroom" | "walkthrough" | "grade12-grammar" | "supplemental";
  order: number;
  displayLessonId?: string;
  displayOrder?: number;
  lessonId?: string;
  lessonTitle?: string;
  parent?: string;
  createdAt?: string;
  removed?: boolean;
  draft: boolean;
  text: string;
};

const stepLabels = {
  english: "English",
  translation: "Translation",
  explanation: "Explanation",
  reasoning: "Reasoning",
};

type Scope = { grade: TeachingGrade; unit: number; section: TeachingSkill };
type ParentTitle = { lessonId: string; segmentId: string };
type ScriptRow = {
  order: number;
  label: string;
  text: string;
  source: ScriptClip["source"];
  clip?: ScriptClip;
};
type ScriptGroup = { key: string; title: string; parent?: ParentTitle; rows: ScriptRow[] };

export function TeachingScriptEditor({
  lesson,
  editable,
  titleForSegment,
  onSaved,
  onSplit,
  onGeminiClipSaved,
  review,
  scope,
  toolbar,
  referenceNarration,
}: ({ lesson: ReadingLesson; scope?: never } | { lesson?: never; scope: Scope }) & {
  toolbar?: (indexes: number[], disabled: boolean) => ReactNode;
  referenceNarration?: string[];
  review?: {
    narration: string[];
    busy: boolean;
    save: (index: number, text: string) => Promise<void>;
    regenerate: (index: number) => void;
  };
  editable: boolean;
  onSaved?: () => void;
  onSplit?: () => void;
  onGeminiClipSaved?: (id: string) => void;
  titleForSegment?: (index: number) => string;
}) {
  const scriptLengthId = useId();
  const [clips, setClips] = useState<ScriptClip[]>([]);
  const request = useRef<Promise<ScriptClip[]> | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [splitting, setSplitting] = useState<string | null>(null);
  const [splitPoints, setSplitPoints] = useState<number[]>([]);
  const splitSource = useRef<HTMLTextAreaElement>(null);
  const [openedClip, setOpenedClip] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedId, setSavedId] = useState("");
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"add" | "ai" | "remove" | "insert" | null>(null);
  const [insertTarget, setInsertTarget] = useState<{ id: string; side: "before" | "after"; label: string } | null>(null);
  const [insertText, setInsertText] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState<string[]>([]);
  const [showRemoved, setShowRemoved] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newText, setNewText] = useState("");
  const [focus, setFocus] = useState("");
  const [sourceMode, setSourceMode] = useState<"textbook" | "paste">("textbook");
  const [pastedSource, setPastedSource] = useState("");
  const [pastedKind, setPastedKind] = useState<"passage" | "exercise" | "explanation">("passage");
  const [pastedReference, setPastedReference] = useState("");
  const [modelChoice, setModelChoice] = useState<"auto" | TeachingModelChoice>("auto");
  const batchDraft = useRef<{ focus: string; offset: number; clips: string[]; total: number | null } | null>(null);
  const [batchProgress, setBatchProgress] = useState("");
  const [geminiDraft, setGeminiDraft] = useState<{ remaining: string[] } | null>(null);
  const [generation, setGeneration] = useState<"idle" | "running" | "paused" | "failed">("idle");
  const generationRequest = useRef<AbortController | null>(null);
  useEffect(() => () => generationRequest.current?.abort(), []);
  const generatingDraft = generation === "running";
  const [notice, setNotice] = useState("");
  const target = lesson
    ? { grade: lesson.grade, unit: lesson.unit, section: lesson.section ?? "reading" }
    : scope!;
  const { grade, unit, section } = target;
  const recoveryKey=`saya-teaching-draft-v1:${grade}:${unit}:${section}`;
  const restoredKey=useRef("");
  useEffect(()=>{if(grade!==12||restoredKey.current===recoveryKey)return;restoredKey.current=recoveryKey;try{const raw=sessionStorage.getItem(recoveryKey);if(!raw)return;const d=JSON.parse(raw);if(!d||!["textbook","paste"].includes(d.sourceMode)||!["passage","exercise","explanation"].includes(d.pastedKind))return;setFocus(d.focus??"");setSourceMode(d.sourceMode);setPastedSource(d.pastedSource??"");setPastedKind(d.pastedKind);setPastedReference(d.pastedReference??"");setNewTitle(d.newTitle??"");setNewText(d.newText??"");setGeminiDraft(d.geminiDraft??null);batchDraft.current=d.batch??null;setMode("ai");setGeneration("paused");setNotice("Recovered unsaved drafts in this browser tab.");}catch{}},[grade,recoveryKey]);
  function retainDraft(batch=batchDraft.current,text=newText,draft=geminiDraft){if(grade!==12)return;try{sessionStorage.setItem(recoveryKey,JSON.stringify({focus,sourceMode,pastedSource,pastedKind,pastedReference,newTitle,newText:text,geminiDraft:draft,batch}));}catch{setNotice("Browser draft storage unavailable. Keep this editor open.");}}
  const url =
    "/api/audio-manager?" +
    new URLSearchParams({
      scripts: "1",
      grade: String(grade),
      unit: String(unit),
      section,
      ...(lesson?.authoredNarration && { layout: "split" }),
    });
  const maxLength = review ? TEACHING_CLIP_MAX : MAX_TEACHING_SCRIPT_CHARS;
  const locked = busy || generatingDraft || review?.busy;
  const canDraftWithGemini = canDraftSupplementalTeachingClips(grade, unit, section);
  const addLimit = geminiDraft ? GEMINI_TEACHING_CLIP_MAX : maxLength;
  const steps = (lesson?.segments ?? []).map(
    () => [] as (ReturnType<typeof spokenStepAt> & { order: number })[],
  );
  for (let cursor = 0; lesson && cursor < lessonClipCount(lesson); cursor++) {
    const step = spokenStepAt(lesson, cursor);
    steps[step.segmentIndex].push({ ...step, order: cursor + 1 });
  }
  const classroom = new Map(
    clips
      .filter(
        (clip) => clip.source === "classroom" && (!clip.lessonId || clip.lessonId === lesson?.id),
      )
      .map((clip) => [clip.order, clip]),
  );
  const used = new Set<string>();
  const groups: ScriptGroup[] = (lesson?.segments ?? []).map((segment, index) => {
    const key = `${lesson!.id}:${segment.id}`;
    const rows: ScriptRow[] = steps[index].map(
      ({ order, step, narration, parts, partIndex, originalCursor }) => {
        const reference = lesson?.existingAudio?.[order - 1];
        const clip = reference
          ? clips.find(
              (item) => item.lessonId === reference.lessonId && item.order === reference.index + 1,
            )
          : classroom.get(order);
        if (clip) used.add(clip.id);
        return {
          order,
          label: lesson?.authoredNarration ? "Clip " + order : reference
            ? "Existing Grammar Clip " + order
            : stepLabels[step] +
              " · Clip " +
              (originalCursor + 1) +
              (parts ? " · Part " + (partIndex + 1) + "/" + parts.length : ""),
          text: referenceNarration?.[order - 1] ?? narration,
          source: reference ? ("grade12-grammar" as const) : ("classroom" as const),
          clip,
        };
      },
    );
    return {
      key,
      title: titleForSegment?.(index) ?? index + 1 + ". " + segment.english,
      parent: { lessonId: lesson!.id, segmentId: segment.id },
      rows,
    };
  });
  for (const clip of [...clips].sort(
    (a, b) =>
      (a.displayLessonId ?? a.lessonId ?? a.source).localeCompare(
        b.displayLessonId ?? b.lessonId ?? b.source,
        undefined,
        { numeric: true },
      ) ||
      (a.displayOrder ?? a.order) - (b.displayOrder ?? b.order) ||
      (a.createdAt ?? "").localeCompare(b.createdAt ?? "") ||
      a.id.localeCompare(b.id),
  )) {
    if (used.has(clip.id)) continue;
    if (lesson?.existingAudio && clip.source === "grade12-grammar") continue;
    const key =
      clip.parent && groups.some((group) => group.key === clip.parent)
        ? clip.parent
        : (clip.lessonId ?? clip.source);
    let group = groups.find((item) => item.key === key);
    if (!group) {
      group = {
        key,
        title:
          clip.lessonTitle ??
          (clip.source === "walkthrough" ? "Textbook walkthrough" : "Teaching clips"),
        parent: undefined,
        rows: [],
      };
      groups.push(group);
    }
    group.rows.push({
      order: clip.order,
      label:
        clip.source === "supplemental"
          ? "Added clip " + (clip.displayOrder ?? group.rows.filter((row) => row.source === "supplemental").length + 1)
          : "Clip " + clip.order,
      text: clip.text,
      source: clip.source,
      clip,
    });
  }

  useEffect(() => {
    if (!request.current) void loadScripts();
    // The parent keys this editor by lesson selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  const removableIds = ({ rows }: ScriptGroup) =>
    rows.flatMap(({ clip }) => (clip && !clip.removed ? [clip.id] : []));
  const selectedIds = groups.flatMap(removableIds).filter((id) => selected.has(id));
  const confirmed = new Set(confirming);
  const completeSelections = groups
    .map(removableIds)
    .filter((ids) => ids.length && ids.every((id) => confirmed.has(id)));
  const individualCount = confirming.length - completeSelections.flat().length;

  function loadScripts(reload = false) {
    if (reload) request.current = null;
    if (!request.current) {
      setError("");
      request.current = fetch(url, { cache: "no-store" })
        .then(async (response) => {
          const data = await readAudioResponse(response, "Could not load scripts.");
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

  function startMode(next: "add" | "ai" | "remove") {
    setNotice("");
    setMode(next);
    if (next === "ai") {
      setNewText("");
      setGeminiDraft(null);
      setGeneration("idle");
      batchDraft.current = null;
      setBatchProgress("");
    }
    setNewTitle(groups.find((group) => group.parent)?.key ?? "");
    if (!loaded) void loadScripts();
  }

  async function generateDraft() {
    if (locked || generationRequest.current || (!geminiDraft && newText.trim())) return;
    const controller = new AbortController();
    generationRequest.current = controller;
    setGeneration("running");
    setError("");
    setNotice("");
    try {
      const params = new URLSearchParams({
        mode: "supplemental-draft",
        grade: String(grade),
        unit: String(unit),
        skill: section,
      });
      type ModelChoice = TeachingModelChoice;
      const labels: Record<ModelChoice, string> = { qwen:"Qwen", openrouter:"OpenRouter", kilo:"Kilo", hydrogen: "Gemini 4 Hydrogen", flash38: "Gemini 3.8 Flash", flash35: "Configured Flash (default 3.5)" };
      const cooldowns = new Map<ModelChoice, number>();
      const requestDraft = async (batchOffset?: number): Promise<{ clips: string[]; completedQuestions: number; totalQuestions: number; nextOffset: number | null; modelId?: string }> => {
        const choices: ModelChoice[] = modelChoice === "auto" ? [...TEACHING_MODEL_CHOICES] : [modelChoice];
        const failures: string[] = [];
        for (const choice of choices) {
          if (controller.signal.aborted) throw new DOMException("Cancelled", "AbortError");
          if (modelChoice === "auto" && (cooldowns.get(choice) ?? 0) > Date.now()) { failures.push(labels[choice] + ": temporarily skipped after provider failure"); continue; }
          const started = Date.now();
          setBatchProgress((batchOffset !== undefined ? `Questions ${batchOffset + 1} onward · ` : "") + "Generating with " + labels[choice] + (failures.length ? " · previous attempts: " + failures.join("; ") : ""));
          let response: Response;
          try {
            response = await fetch(`/api/teaching-script?${params}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: controller.signal,
              body: JSON.stringify({ focus, ...(geminiDraft && { revise: newText.trim() }),
                ...(batchOffset !== undefined && { batchOffset }), modelChoice: choice,
                ...(sourceMode === "paste" && { pasted: { source: pastedSource, kind: pastedKind, reference: pastedReference } }) }),
            });
          } catch (err) {
            if (controller.signal.aborted) throw err;
            failures.push(labels[choice] + ": network failure");
            continue;
          }
          let data;
          try {
            data = await readAudioResponse(response, "Could not generate a draft. No clips were saved.", false);
          } catch (err) {
            if (controller.signal.aborted) throw err;
            if (![408, 422, 424, 429, 500, 502, 503, 504].includes(response.status)) throw err;
            failures.push(labels[choice] + ": HTTP " + response.status);
            continue;
          }
          if (!response.ok) {
            const reason = typeof data.error === "string" ? data.error : "HTTP " + response.status;
            // Invalid scope/auth requests are not fixed by changing model.
            if (![408, 422, 424, 429, 500, 502, 503, 504].includes(response.status)) throw Error(reason);
            if (response.status === 429 || response.status === 503 || response.status === 408) cooldowns.set(choice, Date.now() + (response.status === 408 ? 30000 : 60000));
            failures.push(labels[choice] + ": " + reason);
            continue;
          }
          if (!Array.isArray(data.clips) || !data.clips.length || data.clips.some((clip: unknown) => typeof clip !== "string"))
            throw Error("Invalid draft response.");
          setBatchProgress("Generated with " + labels[choice] + " · " + (data.modelId ?? labels[choice]) + " · " + ((Date.now()-started)/1000).toFixed(1) + "s");
          return data;
        }
        throw Error(failures.join(" | ") + " No new clips were saved by the failed batch. Completed batches are retained in this browser tab.");
      };
      let generated: string[];
      const exerciseBatch = !geminiDraft && (sourceMode === "paste" || !focus.trim() || /^(?:all|full(?: section)?|whole(?: section)?)$/i.test(focus.trim()) || /^(?:comprehension\s+)?exercise\s*[a-z]\s*$/i.test(focus.trim()) || (section === "reading" && /^(?:reading\s+)?paragraphs?\s+\d+(?:\s*(?:and|to|[-–,])\s*\d+)?$/i.test(focus.trim())));
      const batchKey = sourceMode === "paste" ? JSON.stringify([pastedSource, pastedKind, pastedReference]) : focus;
      if (exerciseBatch) {
        if (!batchDraft.current || batchDraft.current.focus !== batchKey)
          batchDraft.current = { focus: batchKey, offset: 0, clips: [], total: null };
        const batch = batchDraft.current;
        while (!controller.signal.aborted) {
          setBatchProgress(`Generating ${sourceMode === "paste" || /paragraph/i.test(focus) || !focus.trim() || /^(?:all|full(?: section)?|whole(?: section)?)$/i.test(focus.trim()) ? "items" : "questions"} ${batch.offset + 1} onward${batch.total ? " of " + batch.total : ""}… ${batch.clips.length} draft clips retained.`);
          const data = await requestDraft(batch.offset);
          if (controller.signal.aborted) return;
          if (!Number.isInteger(data.completedQuestions) || !Number.isInteger(data.totalQuestions) ||
              data.completedQuestions <= batch.offset || data.completedQuestions > data.totalQuestions ||
              (data.nextOffset !== null && data.nextOffset !== data.completedQuestions))
            throw Error("Invalid batch progress response. Refresh to load the latest server.");
          batch.clips.push(...data.clips);
          batch.total = data.totalQuestions;
          batch.offset = data.completedQuestions;
          retainDraft(batch);
          setBatchProgress(`${batch.offset} of ${batch.total} ${sourceMode === "paste" ? "items" : "questions"} generated · ${data.modelId ?? "AI provider"}`);
          if (data.nextOffset === null) break;
        }
        if (controller.signal.aborted) return;
        generated = batch.clips;
        batchDraft.current = null;
      } else {
        const data = await requestDraft();
        generated = data.clips;
      }
      if (controller.signal.aborted) return;
      const [first, ...remaining] = generated;
      setNewText(first);
      const nextDraft={remaining:geminiDraft?[...remaining,...geminiDraft.remaining]:remaining};
      setGeminiDraft(nextDraft);
      retainDraft(null,first,nextDraft);
      setGeneration("idle");
      setNotice(
        geminiDraft
          ? "Draft clip regenerated. Review it before saving."
          : `${remaining.length + 1} draft clips ready. Review and save them in order.${generated.some(clip=>estimatedTeachingSeconds(clip)>45)?" Some long clips need manual split review.":""}`,
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        setGeneration("failed");
        setError(err instanceof Error ? err.message : "Could not generate a draft.");
      }
    } finally {
      if (generationRequest.current === controller) generationRequest.current = null;
    }
  }

  function pauseGeneration() {
    generationRequest.current?.abort();
    generationRequest.current = null;
    setGeneration("paused");
    retainDraft();
    setNotice("Generation paused. Completed batches are retained in this browser tab.");
  }

  function toggleSelection(ids: string[], checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
    setConfirming([]);
  }

  async function changeClips(
    action: "add-script" | "remove-script" | "restore-script",
    ids?: string[],
  ) {
    if (locked) return;
    setBusy(true);
    setNotice("");
    setError("");
    const parent = groups.find(({ key }) => key === newTitle)?.parent;
    try {
      const response = await fetch("/api/audio-manager", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          lesson: target,
          confirmed: true,
          ...(ids ? { ids } : { script: newText.trim(), ...(parent && { parent }) }),
        }),
      });
      const data = await readAudioResponse(response, "Could not add this clip.");
      const updated = new Set<string>(
        ids?.filter((id) => Array.isArray(data.updated) && data.updated.includes(id)),
      );
      if (updated.size) {
        setClips((current) =>
          current.map((clip) =>
            updated.has(clip.id) ? { ...clip, removed: action === "remove-script" } : clip,
          ),
        );
        toggleSelection([...updated], false);
      }
      if (!response.ok || !data.ok)
        throw Error(data.error ?? "Could not update the selected clips.");
      if (action !== "add-script" || !geminiDraft?.remaining.length) setMode(null);
      setConfirming([]);
      setNotice(
        action === "add-script"
          ? "Clip added. Audio preparation is available in Audio Manager."
          : action === "restore-script"
            ? "Clip restored. Generate new audio and whiteboard support if needed."
            : `${updated.size} ${updated.size === 1 ? "clip" : "clips"} removed.`,
      );
      if (action === "add-script") {
        if (geminiDraft && typeof data.id === "string") onGeminiClipSaved?.(data.id);
        setGeneration("idle");
        const [next, ...remaining] = geminiDraft?.remaining ?? [];
        setNewText(next ?? "");
        setGeminiDraft(next ? { remaining } : null);
        if(next)retainDraft(null,next,{remaining});else if(grade===12)try{sessionStorage.removeItem(recoveryKey);}catch{}
        if (geminiDraft && onGeminiClipSaved && typeof data.id === "string") {
          setNotice(
            next
              ? "Clip saved. Whiteboard draft requested. Review the next narration clip."
              : "Clip saved. Look in Review whiteboard support for the AI draft.",
          );
        } else if (next) setNotice("Clip saved. Review the next draft clip.");
        await loadScripts(true);
      }
    } catch (err) {
      setConfirming([]);
      setError(err instanceof Error ? err.message : "Could not update the selected clips.");
    } finally {
      setBusy(false);
    }
  }

  async function insertClip() {
    const script = insertText.trim();
    if (locked || !insertTarget || !script || script.length > maxLength ||
      (grade === 12 && !isValidTeachingClip(script))) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/audio-manager", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "insert-script", lesson: target, ids: [insertTarget.id],
          side: insertTarget.side, script, confirmed: true,
        }),
      });
      const data = await readAudioResponse(response, "Could not insert this clip.");
      if (!response.ok || !data.ok) throw Error(data.error ?? "Could not insert this clip.");
      setMode(null);
      setInsertTarget(null);
      setInsertText("");
      await loadScripts(true);
      // Refresh the whiteboard list with the same clip IDs and new numbering.
      onSplit?.();
      setNotice("Clip inserted. Existing scripts, approved audio and whiteboards are unchanged. Prepare only the new clip.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not insert this clip.");
    } finally {
      setBusy(false);
    }
  }

  function insertControl(clip: ScriptClip, label: string, side: "before" | "after") {
    const active = mode === "insert" && insertTarget?.id === clip.id && insertTarget.side === side;
    if (!editable || clip.source !== "supplemental" || clip.removed || lesson?.authoredNarration) return null;
    if (active) return (
      <div className="my-2 space-y-2 rounded-lg border border-primary/40 p-3">
        <label className="block space-y-1 text-sm">
          <span>New narration {side} {label}</span>
          <Textarea rows={5} autoFocus value={insertText} maxLength={maxLength} disabled={locked}
            onChange={(event) => setInsertText(event.target.value)} />
        </label>
        <p className="text-xs text-muted-foreground">Existing clips keep their approved audio and whiteboards. Only this new clip needs preparation.</p>
        <div className="flex gap-2">
          <Button type="button" size="sm" disabled={locked || !insertText.trim() ||
            insertText.trim().length > maxLength || (grade === 12 && !isValidTeachingClip(insertText.trim()))}
            onClick={() => void insertClip()}>{busy ? "Saving…" : "Insert clip"}</Button>
          <Button type="button" size="sm" variant="ghost" disabled={locked}
            onClick={() => { setMode(null); setInsertTarget(null); setInsertText(""); setError(""); }}>Cancel insertion</Button>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    );
    if (mode || editing || splitting || openedClip) return null;
    return (
      <div className="flex justify-center py-1">
        <Button type="button" variant="ghost" size="sm" disabled={locked || !loaded}
          className="text-xs text-primary" aria-label={`Insert clip ${side} ${label}`}
          onClick={() => {
            setError(""); setNotice(""); setInsertText("");
            setInsertTarget({ id: clip.id, side, label }); setMode("insert");
          }}>
          <Plus className="mr-1 size-3.5" aria-hidden /> Insert clip here
        </Button>
      </div>
    );
  }

  function splitParts(text: string, points: number[]) {
    const ends = [0, ...points, text.length];
    return ends.slice(1).map((end, index) => text.slice(ends[index], end));
  }

  function markSplit(text: string) {
    const source = splitSource.current;
    if (locked || !source || splitPoints.length >= MAX_TEACHING_SPLIT_PARTS - 1) return;
    // A textarea counts each CRLF as one character. Store offsets into the exact saved text.
    let offset = 0;
    for (let visible = 0; visible < source.selectionStart; visible++) {
      if (text[offset] === "\r" && text[offset + 1] === "\n") offset++;
      offset++;
    }
    const points = [...splitPoints, offset].sort((a, b) => a - b);
    if (splitParts(text, points).some((part) => !part.trim())) {
      setError("Choose an unmarked position that leaves narration on both sides.");
      return;
    }
    setSplitPoints(points);
    setError("");
  }

  async function splitClip(clip: ScriptClip) {
    if (locked || !splitPoints.length) return;
    const parts = splitParts(clip.text, splitPoints);
    if (!window.confirm(
      `Split this script into ${parts.length} clips? Audio files stay in the library. Each part needs matching approved audio and whiteboard notes.`,
    )) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/audio-manager", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "split-script", ids: [clip.id], split: parts, confirmed: true }),
      });
      const data = await readAudioResponse(response, "Could not split this clip.");
      if (!response.ok || !data.ok) throw Error(data.error ?? "Could not split this clip.");
      await loadScripts(true);
      setSplitting(null);
      setNotice(`Script split into ${parts.length} clips. Review their whiteboard notes and prepare matching audio.`);
      onSplit?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not split this clip.");
    } finally {
      setBusy(false);
    }
  }

  async function startEdit(source: ScriptClip["source"], order: number, selectedClip?: ScriptClip) {
    if (editing || splitting || openedClip || locked || mode === "insert") return;
    setSavedId("");
    if (review && source === "classroom") {
      setEditing({ id: String(order), text: review.narration[order - 1] });
      return;
    }
    setOpenedClip(source + ":" + order);
    const items = loaded ? clips : await loadScripts();
    const clip =
      selectedClip ?? items.find((item) => item.source === source && item.order === order);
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
      if (review && clip.source === "classroom") {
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
      const data = await readAudioResponse(response, "Could not update this script.");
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
    const catalogClip = clip;
    if (review && source === "classroom")
      clip = { id: String(order), source, order, text: review.narration[order - 1], draft: false };
    const removed = catalogClip?.removed;
    const selecting = mode === "remove";
    const active = editing && clip && editing.id === clip.id;
    const draft = active ? editing.text.trim() : "";
    const splitActive = catalogClip?.id === splitting;
    return (
      <div key={catalogClip?.id ?? order} className="space-y-2 border-t py-3 text-sm leading-loose">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 font-medium">
            {selecting && catalogClip && !removed && (
              <input
                type="checkbox"
                aria-label={"Select " + label}
                disabled={locked}
                checked={selected.has(catalogClip.id)}
                onChange={(event) => toggleSelection([catalogClip.id], event.target.checked)}
              />
            )}
            {catalogClip?.displayOrder !== undefined && (
              <span className="text-xs text-muted-foreground">#{catalogClip.displayOrder}</span>
            )}
            {label}
            {removed && <span className="text-xs text-muted-foreground">Removed</span>}
            {clip?.draft && <span className="text-xs text-primary">Saved draft</span>}
          </label>
          {removed && catalogClip && !selecting && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={locked || Boolean(editing) || mode === "insert"}
              onClick={() => void changeClips("restore-script", [catalogClip.id])}
            >
              Restore clip
            </Button>
          )}
          {editable && !active && !removed && !selecting && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={
                locked ||
                !!editing ||
                !!openedClip ||
                !!splitting ||
                mode === "insert" ||
                (Boolean(review) && !loaded) ||
                (loaded && !clip)
              }
              onClick={() => void startEdit(source, order, catalogClip)}
            >
              {openedClip === source + ":" + order ? "Loading…" : "Edit script"}
            </Button>
          )}
          {editable && catalogClip?.source === "supplemental" && !removed && !mode && !splitActive && (
            <Button
              type="button"
              size="icon"
              variant="outline"
              title="Split script"
              aria-label={`Split ${label}`}
              disabled={locked || Boolean(editing || splitting || openedClip)}
              onClick={() => {
                setError("");
                setSplitPoints([]);
                setSplitting(catalogClip.id);
              }}
            >
              <Plus className="size-4" aria-hidden />
            </Button>
          )}
          {review && source === "classroom" && !active && !removed && !selecting && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={locked || !!editing || !!splitting || mode === "insert" || !loaded}
              onClick={() => {
                setSavedId("");
                review.regenerate(order - 1);
              }}
            >
              Regenerate clip
            </Button>
          )}
        </div>
        {splitActive && catalogClip ? (
          <div className="space-y-2">
            <p className="text-muted-foreground">
              Place the cursor where a new clip should start and click Mark split. Repeat for each split.
            </p>
            <Textarea
              aria-label={`Split point for ${label}`}
              rows={8}
              readOnly
              value={catalogClip.text}
              ref={splitSource}
            />
            <Button type="button" size="sm" variant="outline"
              disabled={locked || splitPoints.length >= MAX_TEACHING_SPLIT_PARTS - 1}
              onClick={() => markSplit(catalogClip.text)}>
              Mark split
            </Button>
            {splitPoints.length > 0 && (
              <ol className="space-y-2" aria-label="Resulting clips">
                {splitParts(catalogClip.text, splitPoints).map((part, index) => (
                  <li key={index === 0 ? 0 : splitPoints[index - 1]}
                    className="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
                    <div className="min-w-0">
                      <span className="font-semibold">Part {index + 1}</span>
                      <p className="truncate text-muted-foreground">{part.trim()}</p>
                    </div>
                    {index > 0 && (
                      <Button type="button" size="sm" variant="ghost" disabled={locked}
                        aria-label={`Remove split before part ${index + 1}`}
                        onClick={() => {
                          setSplitPoints((points) => points.filter((_, point) => point !== index - 1));
                          setError("");
                        }}>
                        Remove split
                      </Button>
                    )}
                  </li>
                ))}
              </ol>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={locked || !splitPoints.length}
                onClick={() => void splitClip(catalogClip)}>
                {splitPoints.length ? `Split into ${splitPoints.length + 1} clips` : "Split script"}
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={locked}
                onClick={() => { setSplitting(null); setError(""); }}>
                Cancel
              </Button>
            </div>
            {error && <p role="alert" className="text-destructive">{error}</p>}
          </div>
        ) : active && clip ? (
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
          !removed && (
            <p className="whitespace-pre-wrap">
              {referenceNarration && source === "grade12-grammar"
                ? original
                : (clip?.text ?? original)}
            </p>
          )
        )}
        {clip && savedId === clip.id && (
          <p role="status" className="text-primary">
            {review && source === "classroom"
              ? "Draft saved for review."
              : "Saved. Audio Manager will use this draft for the next generation."}
          </p>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {toolbar?.(
          review?.narration.flatMap((_, i) => (classroom.get(i + 1)?.removed ? [] : [i])) ?? [],
          Boolean(locked || editing || splitting || mode || !loaded),
        )}
        {!lesson?.authoredNarration && <>
        {canDraftWithGemini && editable && (
          <Button type="button" disabled={locked || Boolean(editing || splitting) || mode !== null}
            onClick={() => startMode("ai")}>
            <Sparkles className="mr-1 h-4 w-4" aria-hidden="true" /> Generate with AI
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={locked || Boolean(editing || splitting) || mode !== null}
          onClick={() => startMode("add")}
        >
          Add clip
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={locked || Boolean(editing || splitting) || mode !== null}
          onClick={() => startMode("remove")}
        >
          Remove clips
        </Button>
        </>}
        {!lesson?.authoredNarration && !mode && clips.some((clip) => clip.removed) && (
          <Button
            type="button"
            variant="ghost"
            disabled={locked || Boolean(editing)}
            aria-pressed={showRemoved}
            onClick={() => setShowRemoved((current) => !current)}
          >
            {showRemoved ? "Hide removed clips" : "Show removed clips"}
          </Button>
        )}
        {mode === "remove" && (
          <Button
            type="button"
            variant="destructive"
            disabled={locked || !selectedIds.length}
            onClick={() => setConfirming([...new Set(selectedIds)])}
          >
            Remove selected ({selectedIds.length})
          </Button>
        )}
        {mode && mode !== "insert" && (
          <Button
            type="button"
            variant="ghost"
            disabled={locked}
            onClick={() => {
              setMode(null);
              setGeneration("idle");
              batchDraft.current = null;
              setBatchProgress("");
              if (geminiDraft) {
                setGeminiDraft(null);
                setNewText("");
              }
              setConfirming([]);
              setSelected(new Set());
            }}
          >
            Cancel
          </Button>
        )}
      </div>
      {(mode === "add" || mode === "ai") && (
        <div className="space-y-2 rounded-lg border p-3">
          {!!lesson?.segments.length && (
            <label className="block space-y-1 text-sm">
              <span>Title</span>
              <select
                className="block w-full rounded-lg border bg-background p-2"
                value={newTitle}
                disabled={locked}
                onChange={(event) => setNewTitle(event.target.value)}
              >
                {groups
                  .filter(({ parent }) => parent)
                  .map(({ key, title }) => (
                    <option key={key} value={key}>
                      {title}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {mode === "ai" && canDraftWithGemini && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="font-semibold">AI Teaching Script Generator</span>
                <span className="text-muted-foreground">Admin only</span>
              </div>
              <label className="block space-y-1 text-sm">
                <span>AI model</span>
                <select className="block w-full rounded-lg border bg-background p-2" value={modelChoice} disabled={locked}
                  onChange={(event) => setModelChoice(event.target.value as typeof modelChoice)}>
                  <option value="auto">Automatic (Qwen → OpenRouter → Kilo → Gemini)</option>
                  <option value="qwen">Qwen</option>
                  <option value="openrouter">OpenRouter</option>
                  <option value="kilo">Kilo</option>
                  <option value="hydrogen">Gemini 4 Hydrogen</option>
                  <option value="flash38">Gemini 3.8 Flash</option>
                  <option value="flash35">Configured Gemini Flash (default 3.5)</option>
                </select>
              </label>
              <p className="text-xs text-muted-foreground">Smart Split targets 30 seconds at natural sentence boundaries. Review and save each clip; nothing is published automatically.</p>
              {!geminiDraft && <>
                <label className="block space-y-1 text-sm">
                  <span>Source mode</span>
                  <select className="block w-full rounded-lg border bg-background p-2" value={sourceMode}
                    disabled={locked || Boolean(batchDraft.current?.clips.length)}
                    onChange={event => { setSourceMode(event.target.value as typeof sourceMode); batchDraft.current = null; setBatchProgress(""); }}>
                    <option value="textbook">Select textbook portion</option>
                    <option value="paste">Paste text</option>
                  </select>
                </label>
                {sourceMode === "paste" && <>
                  <label className="block space-y-1 text-sm">
                    <span>Teaching format</span>
                    <select className="block w-full rounded-lg border bg-background p-2" value={pastedKind}
                      disabled={locked || Boolean(batchDraft.current?.clips.length)}
                      onChange={event => { setPastedKind(event.target.value as typeof pastedKind); batchDraft.current = null; }}>
                      <option value="passage">Paragraph / sentence — phrase translation + grammar</option>
                      <option value="exercise">Exercise — full sentence translation + reasoning</option>
                      <option value="explanation">Other explanation — full sentence translation</option>
                    </select>
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span>Paste textbook text</span>
                    <Textarea rows={8} maxLength={20000} value={pastedSource} disabled={locked || Boolean(batchDraft.current?.clips.length)}
                      onChange={event => { setPastedSource(event.target.value); batchDraft.current = null; setBatchProgress(""); }} />
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span>Optional reference (word list or previous exercise)</span>
                    <Textarea rows={3} maxLength={4000} value={pastedReference} disabled={locked || Boolean(batchDraft.current?.clips.length)}
                      onChange={event => { setPastedReference(event.target.value); batchDraft.current = null; }} />
                  </label>
                  <p className="text-xs text-muted-foreground">{pastedSource.length.toLocaleString()} / 20,000 characters. Number each exercise question on a new line.</p>
                </>}
              </>}
              {!geminiDraft && sourceMode === "textbook" && (
                <label className="block space-y-1 text-sm">
                  <span>Textbook portion</span>
                  <input
                    className="block w-full rounded-lg border bg-background p-2"
                    placeholder="Blank = entire section; or Reading paragraph 1 / Exercise B"
                    value={focus}
                    maxLength={240}
                    disabled={locked || Boolean(newText.trim()) || Boolean(batchDraft.current?.clips.length)}
                    onChange={(event) => { setFocus(event.target.value); batchDraft.current = null; setBatchProgress(""); }}
                  />
                </label>
              )}
              {batchProgress && <p role="status" className="text-sm text-muted-foreground">{batchProgress}</p>}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={locked || (geminiDraft ? !newText.trim() : Boolean(newText.trim()) || (sourceMode === "paste" && !pastedSource.trim()))}
                  onClick={() => void generateDraft()}
                >
                  {generatingDraft
                    ? "Preparing draft clips…"
                    : generation === "paused"
                      ? "Resume generation"
                      : geminiDraft
                        ? "Regenerate draft clip"
                        : generation === "failed"
                          ? "Regenerate with AI"
                          : "Generate with AI"}
                </Button>
                {generatingDraft && (
                  <Button type="button" size="sm" variant="outline" onClick={pauseGeneration}>
                    Pause generation
                  </Button>
                )}
              </div>
            </div>
          )}
          {(mode === "add" || geminiDraft) && <>
          <label className="block space-y-1 text-sm">
            <span>New clip narration</span>
            <Textarea
              value={newText}
              rows={5}
              disabled={locked}
              onChange={(event) => setNewText(event.target.value)}
            />
          </label>
          {geminiDraft && (
            <p className="text-sm text-muted-foreground">
              {newText.trim().length.toLocaleString()} / 2,000 characters ·{" "}
              {geminiDraft.remaining.length + 1} draft clips left
            </p>
          )}
          {grade === 12 && newText.trim() && !isValidTeachingClip(newText.trim()) && (
            <p className="text-sm text-destructive">
              Use plain spoken narration within the character limit.
            </p>
          )}
          <Button
            type="button"
            size="sm"
            disabled={
              locked ||
              !newText.trim() ||
              newText.trim().length > addLimit ||
              (grade === 12 && !isValidTeachingClip(newText.trim()))
            }
            onClick={() => void changeClips("add-script")}
          >
            Save clip
          </Button>
          </>}
        </div>
      )}
      {confirming.length > 0 && (
        <div className="space-y-2 rounded-lg border border-destructive/30 p-3">
          <p>
            Remove {completeSelections.length} whole{" "}
            {completeSelections.length === 1 ? "title" : "titles"} and {individualCount} individual{" "}
            {individualCount === 1 ? "clip" : "clips"}? {confirming.length} clips total. Associated generated audio and whiteboard support will be deleted. Restoring a clip restores its script only; audio and whiteboards must be regenerated.
          </p>
          <ul className="max-h-32 list-disc overflow-auto pl-5 text-sm">
            {groups.flatMap(({ title, rows }) =>
              rows.flatMap(({ clip, label }) =>
                clip && confirmed.has(clip.id)
                  ? [
                      <li key={clip.id}>
                        {title} · {label}
                      </li>,
                    ]
                  : [],
              ),
            )}
          </ul>
          <Button
            type="button"
            variant="destructive"
            disabled={locked || confirming.some((id) => !selectedIds.includes(id))}
            onClick={() => void changeClips("remove-script", confirming)}
          >
            Confirm removal
          </Button>
        </div>
      )}
      {notice && (
        <p role="status" className="text-sm text-primary">
          {notice}
        </p>
      )}
      {mode === "remove" && !loaded && !error && <p role="status">Loading clips…</p>}
      {!loaded && error && (
        <Button variant="outline" type="button" onClick={() => void loadScripts(true)}>
          Retry loading clips
        </Button>
      )}
      {groups.map(({ key, title, rows }) => {
        const ids = removableIds({ key, title, rows });
        const visibleRows =
          showRemoved && mode !== "remove" ? rows : rows.filter(({ clip }) => !clip?.removed);
        if (!visibleRows.length) return null;
        const checked = ids.length > 0 && ids.every((id) => selected.has(id));
        const partlyChecked = ids.some((id) => selected.has(id)) && !checked;
        return (
          <div key={key} className="flex items-start gap-2">
            {mode === "remove" && ids.length > 0 && (
              <input
                type="checkbox"
                className="mt-5"
                aria-label={"Select title " + title}
                disabled={locked}
                checked={checked}
                ref={(input) => {
                  if (input) input.indeterminate = partlyChecked;
                }}
                onChange={(event) => toggleSelection(ids, event.target.checked)}
              />
            )}
            <details
              className="min-w-0 flex-1 rounded-lg border p-4"
              onToggle={(event) => {
                if (event.currentTarget.open && !loaded) void loadScripts();
              }}
            >
              <summary className="cursor-pointer">
                {title}
                {rows.length > 0 && rows.every(({ clip }) => clip?.removed) && (
                  <span className="ml-2 text-xs text-muted-foreground">Removed</span>
                )}
              </summary>
              <div className="mt-3">
                {visibleRows.map(({ source, order, label, text, clip }, index) => (
                  <Fragment key={clip?.id ?? `${source}:${order}`}>
                    {/* Before the first active supplemental clip, then after each one. */}
                    {clip && !visibleRows.slice(0, index).some((row) =>
                      row.clip?.source === "supplemental" && !row.clip.removed) &&
                      insertControl(clip, label, "before")}
                    {scriptRow(source, order, label, text, clip)}
                    {clip && insertControl(clip, label, "after")}
                  </Fragment>
                ))}
              </div>
            </details>
          </div>
        );
      })}
      {error && !editing && mode !== "insert" && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
