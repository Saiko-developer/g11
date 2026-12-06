import { Grade12ReadingTiming } from "./Grade12ReadingTiming";
import type { ReadingTiming } from "@/lib/classroom/reading-cues";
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
  preparedDraft?: Grade12BoardSupport;
  preparedDraftOutdated?: boolean;
  audioApproved: boolean;
  registered: boolean;
  readingTiming?: ReadingTiming;
};

type SupportDraft = {
  narrationHash: string;
  support: Grade12BoardSupport;
  revision: number;
  approved?: boolean;
};

export function Grade12SupportReview({
  unit,
  skill,
  requestedClips,
  splitRevision,
  onRequestFinished,
  draftOwner,
}: {
  unit: number;
  skill: Grade12Skill;
  requestedClips?: string[];
  splitRevision?: number;
  onRequestFinished?: (id: string) => void;
  draftOwner?: string;
}) {
  const [open, setOpen] = useState(false);
  const [clips, setClips] = useState<Clip[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, SupportDraft>>({});
  const [draftErrors, setDraftErrors] = useState<Record<string, string>>({});
  const [manualRequests, setManualRequests] = useState<string[]>([]);
  const [refresh, setRefresh] = useState(0);
  const unitOneReading = unit === 1 && skill === "reading";
  const [splitReading, setSplitReading] = useState(unitOneReading);
  const url = `/api/teaching-script?mode=board-support&unit=${unit}&skill=${skill}${splitReading ? "&layout=split" : ""}`;
  const manualTiming = unitOneReading && !splitReading;
  const pending = manualTiming
    ? []
    : [...(unitOneReading ? [] : (requestedClips ?? [])), ...manualRequests];
  const nextClip = pending[0];
  const cacheKey = draftOwner ? `teaching-whiteboard-draft:${draftOwner}:${unit}:${skill}` : null;
  const [activeClip, setActiveClip] = useState<string | null>(null);
  const [lastGeneratedClip, setLastGeneratedClip] = useState<string | null>(null);

  useEffect(() => {
    if (!activeClip && nextClip) setActiveClip(nextClip);
  }, [activeClip, nextClip]);

  useEffect(() => {
    if (!cacheKey) return;
    try {
      const saved = sessionStorage.getItem(cacheKey);
      if (saved) setDrafts(JSON.parse(saved));
    } catch {
      // Drafts remain usable in memory if browser storage is unavailable.
    }
  }, [cacheKey]);

  useEffect(() => {
    if (!cacheKey) return;
    try {
      const unapproved = Object.entries(drafts).filter(([, draft]) => !draft.approved);
      if (unapproved.length)
        sessionStorage.setItem(cacheKey, JSON.stringify(Object.fromEntries(unapproved)));
      else if (clips) sessionStorage.removeItem(cacheKey);
    } catch {
      // Draft review can continue without browser storage.
    }
  }, [cacheKey, clips, drafts]);

  useEffect(() => {
    if (!activeClip || manualTiming) return;
    const id = activeClip;
    const controller = new AbortController();
    setDraftErrors((current) => ({ ...current, [id]: "" }));
    void fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "generate", clip: id }),
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) throw Error(data.error);
        const support = boardSupportSchema.parse(data.support);
        if (splitReading) setLastGeneratedClip(id);
        setDrafts((current) => ({
          ...current,
          [id]: {
            narrationHash: data.narrationHash,
            support,
            revision: (current[id]?.revision ?? Date.now()) + 1,
          },
        }));
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setDraftErrors((current) => ({
            ...current,
            [id]: error instanceof Error ? error.message : "Could not draft support.",
          }));
      })
      .finally(() => {
        if (controller.signal.aborted) return;
        onRequestFinished?.(id);
        setManualRequests((current) => current.filter((clip) => clip !== id));
        setRefresh((current) => current + 1);
        setActiveClip(null);
      });
    return () => controller.abort();
  }, [activeClip, manualTiming, onRequestFinished, splitReading, url]);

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
  }, [open, url, revision, refresh, splitRevision]);
  return (
    <details
      className="space-y-3 rounded-xl border p-4"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold">
        Review whiteboard support{pending.length > 0 ? " · Preparing draft" : ""}
      </summary>
      {open && (
        <>
          <p className="text-sm text-muted-foreground">
            {manualTiming
              ? "Play the approved MP3 and mark when each narration anchor begins. Save a draft to continue later. Approved timings take effect when the section meets the existing publishing requirements."
              : "Review notes against the saved narration. Once every clip has reviewed notes and approved audio for the same script, the section can open to students."}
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
          {unitOneReading && (
            <Button
              variant="outline"
              className="ml-2"
              onClick={() => {
                setClips(null);
                setError("");
                setManualRequests([]);
                setActiveClip(null);
                setLastGeneratedClip(null);
                setSplitReading(!splitReading);
              }}
            >
              {splitReading ? "View original clip timings" : "Review split clips"}
            </Button>
          )}
          {error && <p role="alert">{error}</p>}
          {clips?.length === 0 && <p>Add your narration in Teaching Setup first.</p>}
          {clips?.map((clip) => {
            if (manualTiming && clip.readingTiming)
              return (
                <Grade12ReadingTiming
                  key={`${clip.id}:${clip.readingTiming.versionId}:${clip.readingTiming.cueVersion}:${revision}`}
                  timing={clip.readingTiming}
                  id={clip.id}
                  narrationHash={clip.narrationHash}
                  order={clip.order}
                  text={clip.text}
                  url={url}
                />
              );
            const candidate = manualTiming ? undefined : drafts[clip.id];
            const draft =
              candidate?.narrationHash === clip.narrationHash && !candidate.approved
                ? candidate
                : undefined;
            return (
              <ReviewClip
                key={`${clip.id}:${clip.narrationHash}:${revision}:${candidate?.revision ?? 0}`}
                clip={clip}
                allowGenerate={!manualTiming}
                openDraft={Boolean(draft && lastGeneratedClip === clip.id)}
                url={url}
                skill={skill}
                bilingualReading={(unit === 2 || unit === 3) && skill === "reading"}
                allowPreparedReplacement={unit === 3 && skill === "reading"}
                draft={draft?.support}
                draftError={draftErrors[clip.id]}
                preparing={pending.includes(clip.id)}
                onApproved={() => {
                  if (candidate)
                    setDrafts((current) => ({
                      ...current,
                      [clip.id]: { ...candidate, approved: true },
                    }));
                  setRefresh((current) => current + 1);
                }}
                onGenerate={() =>
                  setManualRequests((current) =>
                    current.includes(clip.id) ? current : [...current, clip.id],
                  )
                }
              />
            );
          })}
        </>
      )}
    </details>
  );
}

function ReviewClip({
  clip,
  allowGenerate,
  openDraft,
  url,
  skill,
  bilingualReading,
  allowPreparedReplacement,
  draft,
  draftError,
  preparing,
  onGenerate,
  onApproved,
}: {
  clip: Clip;
  allowGenerate: boolean;
  openDraft: boolean;
  url: string;
  skill: Grade12Skill;
  bilingualReading: boolean;
  allowPreparedReplacement: boolean;
  draft?: Grade12BoardSupport;
  draftError?: string;
  preparing: boolean;
  onGenerate: () => void;
  onApproved: () => void;
}) {
  const [selectedPrepared, setSelectedPrepared] = useState<Grade12BoardSupport | undefined>();
  const initial = selectedPrepared ?? draft ?? clip.support ?? clip.preparedDraft;
  const [title, setTitle] = useState(initial?.title ?? "");
  const [notes, setNotes] = useState(initial?.notes.join("\n") ?? "");
  const [focus, setFocus] = useState(initial?.focus.join("\n") ?? "");
  const [formulas, setFormulas] = useState(initial?.formulas.join("\n") ?? "");
  const [example, setExample] = useState(initial?.example ?? "");
  const [currentEnglish, setCurrentEnglish] = useState(initial?.currentSentence?.english ?? initial?.example ?? "");
  const [currentBurmese, setCurrentBurmese] = useState(initial?.currentSentence?.burmese ?? "");
  const [incorrect, setIncorrect] = useState(initial?.incorrect ?? "");
  const [check, setCheck] = useState(initial?.check ?? "");
  const [writingPhase, setWritingPhase] = useState(initial?.writingPhase?.toString() ?? "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const lines = (value: string) =>
    value
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  function usePreparedWhiteboard() {
    const prepared = clip.preparedDraft;
    if (!prepared) return;
    setSelectedPrepared(prepared);
    setTitle(prepared.title);
    setNotes(prepared.notes.join("\n"));
    setFocus(prepared.focus.join("\n"));
    setFormulas(prepared.formulas.join("\n"));
    setExample(prepared.example ?? "");
    setCurrentEnglish(prepared.currentSentence?.english ?? prepared.example ?? "");
    setCurrentBurmese(prepared.currentSentence?.burmese ?? "");
    setIncorrect(prepared.incorrect ?? "");
    setCheck(prepared.check ?? "");
    setWritingPhase(prepared.writingPhase?.toString() ?? "");
    setMessage("Prepared whiteboard loaded. Review and approve to replace the saved support.");
  }
  async function approve() {
    const keepLegacyExample = bilingualReading && !currentBurmese.trim() && currentEnglish === initial?.example;
    const currentSentence =
      bilingualReading && !keepLegacyExample && (currentEnglish.trim() || currentBurmese.trim())
        ? { english: currentEnglish, burmese: currentBurmese }
        : undefined;
    const support = boardSupportSchema.safeParse({
      title,
      notes: lines(notes),
      focus: lines(focus),
      formulas: lines(formulas),
      example: !bilingualReading || keepLegacyExample ? example : undefined,
      currentSentence,
      incorrect,
      check,
      ...(writingPhase && { writingPhase: Number(writingPhase) }),
      ...(initial?.guidanceOnly && { guidanceOnly: true }),
      ...(example === initial?.example && { parts: initial?.parts }),
    });
    if (!support.success) {
      setMessage(support.error.issues.some((issue) => issue.path[0] === "currentSentence")
        ? "Enter the current sentence in both English and Burmese. Each field allows up to 1,000 characters."
        : "Enter a title and one to six concise notes. Check the field lengths.");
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
      onApproved();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not approve support.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="space-y-3 rounded-lg border p-3" open={openDraft || undefined}>
      <summary className="cursor-pointer">
        Clip {clip.order} · {initial?.title ?? "Support needed"}
        {" · "}
        {clip.audioApproved ? "Audio approved" : "Audio pending"}
      </summary>
      <p className="max-h-48 overflow-auto whitespace-pre-wrap rounded border p-3 text-sm">
        {clip.text}
      </p>
      {draft && !selectedPrepared && <p className="text-sm text-muted-foreground">Gemini draft ready for review.</p>}
      {clip.preparedDraft && allowPreparedReplacement && (
        <Button
          type="button"
          variant="outline"
          disabled={!clip.registered || busy || preparing}
          onClick={usePreparedWhiteboard}
        >
          Use Prepared Whiteboard
        </Button>
      )}
      {selectedPrepared && (
        <p className="text-sm text-muted-foreground">
          Prepared whiteboard selected. The approved support stays unchanged until you approve.
        </p>
      )}
      {!draft && !clip.support && clip.preparedDraft && (
        <p className="text-sm text-muted-foreground">Prepared draft ready for review.</p>
      )}
      {!draft && clip.preparedDraftOutdated && (
        <p className="text-sm text-muted-foreground">
          This narration has changed. Review the current script before writing or generating new notes.
        </p>
      )}
      {draftError && <p role="alert">{draftError}</p>}
      {!allowGenerate && (
        <p className="text-sm text-muted-foreground">
          Timed cues are available for the matching approved recordings in the Unit 1 archive. You
          can still review static support for this clip.
        </p>
      )}
      {allowGenerate && (
        <Button
          type="button"
          variant="outline"
          disabled={!clip.registered || busy || preparing}
          onClick={onGenerate}
        >
          {preparing
            ? "Preparing whiteboard draft…"
            : draft || draftError
              ? "Regenerate whiteboard draft"
              : "Generate whiteboard draft"}
        </Button>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {(
          [
            ["Title", title, setTitle],
            ["Notes, one per line", notes, setNotes],
            ["Highlights, one per line", focus, setFocus],
            ["Formulas, one per line", formulas, setFormulas],
            ...(bilingualReading ? [
              ["Current sentence (English)", currentEnglish, setCurrentEnglish],
              ["Current sentence (Burmese)", currentBurmese, setCurrentBurmese],
            ] as const : [["Example", example, setExample]] as const),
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
      <Button disabled={busy || !clip.registered || preparing} onClick={() => void approve()}>
        Approve support notes
      </Button>
      {message && <p role="status">{message}</p>}
    </details>
  );
}
