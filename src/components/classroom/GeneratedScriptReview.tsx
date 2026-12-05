import { grade12ReadingSplitLesson } from "@/lib/classroom/grade12-reading-split";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  TEACHING_SCRIPT_BATCH_SIZE,
  type GeneratedTeachingSkill,
  type TeachingScriptState,
} from "@/lib/classroom/teaching-script";
import { getUnitLesson, skillLabels } from "@/lib/classroom/unit-course";
import { TeachingScriptEditor } from "./TeachingScriptEditor";

type Edit = { index: number; text: string };

async function requestScript<T>(url: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(
    url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal,
        }
      : { cache: "no-store", signal },
  );
  const data = await response.json();
  if (!response.ok) throw Error(data.error ?? "Could not open the teaching script.");
  return data;
}

export function GeneratedScriptReview({ skill, onSplit }: { skill: GeneratedTeachingSkill; onSplit?: () => void }) {
  const lesson = skill === "reading" ? grade12ReadingSplitLesson : getUnitLesson(12, 1, skill)!;
  const url = `/api/teaching-script?grade=12&unit=1&skill=${skill}`;
  const [state, setState] = useState<TeachingScriptState | null>(null);
  const [work, setWork] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const generation = useRef<AbortController | null>(null);
  useEffect(() => () => generation.current?.abort(), []);

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    void requestScript<TeachingScriptState>(url, undefined, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState(data);
      },
      (err: Error) => {
        if (!controller.signal.aborted) setError(err.message);
      },
    );
    return () => controller.abort();
  }, [url, refresh]);

  async function save(clips: Edit[], signal?: AbortSignal) {
    if (!state) return;
    const next = await requestScript<TeachingScriptState>(
      url,
      { action: "save", revision: state.revision, clips },
      signal,
    );
    setReviewed(false);
    setState(next);
  }

  async function run(label: string, operation: () => Promise<void>) {
    if (work) return;
    setWork(label);
    setError("");
    setMessage("");
    try {
      await operation();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Teaching script operation failed.");
    } finally {
      setWork("");
    }
  }

  function generate(indexes: number[]) {
    if (!state || work || generation.current) return;
    void run("Generating draft…", async () => {
      const controller = new AbortController();
      generation.current = controller;
      try {
        const clips: Edit[] = [];
        for (let offset = 0; offset < indexes.length; offset += TEACHING_SCRIPT_BATCH_SIZE) {
          setWork(`Generating draft… ${clips.length} of ${indexes.length} clips ready`);
          const result = await requestScript<{ clips: Edit[] }>(
            url,
            {
              action: "generate",
              revision: state.revision,
              indexes: indexes.slice(offset, offset + TEACHING_SCRIPT_BATCH_SIZE),
            },
            controller.signal,
          );
          clips.push(...result.clips);
        }
        setWork("Saving draft…");
        await save(clips, controller.signal);
        setMessage(
          `Draft saved for review. ${clips.length} ${clips.length === 1 ? "clip" : "clips"} updated.`,
        );
      } finally {
        generation.current = null;
      }
    });
  }

  function advance(action: "approve" | "prepare" | "publish") {
    if (!state?.revision || (action === "approve" && !reviewed)) return;
    const labels = {
      approve: "Approving script…",
      prepare: "Preparing Audio Manager…",
      publish: "Checking approved audio…",
    };
    void run(labels[action], async () => {
      setState(await requestScript<TeachingScriptState>(url, { action, revision: state.revision }));
      setMessage(
        {
          approve: "Script approved for audio preparation.",
          prepare:
            "Approved scripts are ready in Audio Manager. Generate or upload recordings there, then approve the recordings.",
          publish: "This script and its approved recordings are available in the classroom.",
        }[action],
      );
    });
  }

  return (
    <section className="space-y-4 rounded-xl border p-5" aria-label="Teaching script review">
      <h2 className="text-xl font-bold">{skillLabels[skill]} teaching script</h2>
      {skill === "reading" && <p className="text-sm text-muted-foreground">
        The 24 split scripts use the original narration. Each split clip needs matching approved audio before classroom publication.
      </p>}
      {state ? (
        <>
          <p className="text-sm text-muted-foreground" role="status">
            {work ||
              message ||
              (state.published
                ? "Published to the classroom."
                : state.prepared
                  ? "Waiting for approved recordings from Audio Manager."
                  : state.reviewed
                    ? "Script approved. Ready to prepare audio."
                    : "Review draft narration before approving it.")}
          </p>
          <TeachingScriptEditor
            lesson={lesson}
            onSplit={onSplit}
            editable
            toolbar={(indexes, disabled) => (
              <>
                <Button disabled={disabled || !indexes.length} onClick={() => generate(indexes)}>
                  {state.revision ? "Regenerate section script" : "Generate Teaching Script"}
                </Button>
                {(!state.revision || state.awaitingSplitSave) && (
                  <Button
                    variant="outline"
                    disabled={disabled}
                    onClick={() =>
                      void run("Saving draft…", async () =>
                        save(state.narration.map((text, index) => ({ text, index }))),
                      )
                    }
                  >
                    {state.awaitingSplitSave ? "Save split scripts as draft" : "Use current script as draft"}
                  </Button>
                )}
              </>
            )}
            review={{
              narration: state.narration,
              busy: Boolean(work),
              save: async (index, text) => {
                setWork("Saving draft…");
                setMessage("");
                setError("");
                try {
                  await save([{ index, text }]);
                } finally {
                  setWork("");
                }
              },
              regenerate: (index) => generate([index]),
            }}
          />
          {!state.reviewed && (
            <>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={reviewed}
                  disabled={Boolean(work) || !state.revision || state.awaitingSplitSave}
                  onChange={(event) => setReviewed(event.target.checked)}
                />
                I checked every clip against the textbook and reviewed the spoken wording.
              </label>
              <Button disabled={Boolean(work) || !reviewed} onClick={() => advance("approve")}>
                Approve script
              </Button>
            </>
          )}
          {state.reviewed && (
            <div className="flex flex-wrap items-center gap-2">
              <Button disabled={Boolean(work)} onClick={() => advance("prepare")}>
                Prepare Audio
              </Button>
              {state.prepared && (
                <>
                  <Button asChild variant="outline">
                    <a href={`/admin?panel=audio&teachingSkill=${skill}`}>Open Audio Manager</a>
                  </Button>
                  <Button disabled={Boolean(work)} onClick={() => advance("publish")}>
                    Publish with approved audio
                  </Button>
                </>
              )}
            </div>
          )}
        </>
      ) : (
        !error && <p role="status">Loading script…</p>
      )}
      {error && (
        <div className="space-y-2">
          <p role="alert" className="text-destructive">
            {error}
          </p>
          <Button
            variant="outline"
            disabled={Boolean(work)}
            onClick={() => setRefresh((value) => value + 1)}
          >
            Reload script
          </Button>
        </div>
      )}
    </section>
  );
}
