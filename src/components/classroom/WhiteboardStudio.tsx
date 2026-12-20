import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Whiteboard } from "@/lib/classroom/chalk-engine/whiteboard";
import { type BoardElement, type BoardColor } from "@/lib/classroom/chalk-engine/schema";
import {
  directorDraftSchema,
  directorIssues,
  type DirectorDraft,
  type DirectorSkill,
} from "@/lib/classroom/chalk-engine/lesson-director";
import { directorCues } from "@/lib/classroom/chalk-engine/director-timing";
import {
  deleteObject,
  moveObject,
  resizeObject,
  orderedElements,
  replacePages,
  studioWarnings,
  suggestStudioTiming,
} from "@/lib/classroom/chalk-engine/studio";
import { shapeOf } from "@/lib/classroom/chalk-engine/shapes";
import { cueFraction, type ReviewedCue } from "@/lib/classroom/chalk-timeline";
import { StudioVoiceCommand } from "./StudioVoiceCommand";
import {
  draftKey,
  profileKey,
  readProfile,
  readStudioDraft,
  saveStudioDraft,
  studioRequest,
  type StudioClip,
} from "./studio-client";
const palette = {
  "--wb-ink": "#253e37",
  "--wb-blue": "#235fa4",
  "--wb-red": "#ad3d44",
  "--wb-green": "#1c7857",
  "--wb-orange": "#b56b1c",
  "--wb-purple": "#70449c",
} as CSSProperties;
const colors: BoardColor[] = ["ink", "blue", "red", "green", "orange", "purple"];
type Props = {
  skill: DirectorSkill;
  clip: StudioClip;
  owner: string;
  version: string;
  draft: DirectorDraft;
  onChange: (draft: DirectorDraft) => void;
  disabled: boolean;
  duration: number;
  peaks: number[];
  legacy: readonly ReviewedCue[];
};
export function WhiteboardStudio({
  skill,
  clip,
  owner,
  version,
  draft,
  onChange,
  disabled,
  duration,
  peaks,
  legacy,
}: Props) {
  const [drawing, setDrawing] = useState(false);
  const [pageIndex, setPage] = useState(0),
    [selected, setSelected] = useState(""),
    [instruction, setInstruction] = useState(""),
    [profile, setProfile] = useState(() => readProfile(owner, skill));
  const [undo, setUndo] = useState<DirectorDraft[]>([]),
    [redo, setRedo] = useState<DirectorDraft[]>([]),
    [proposal, setProposal] = useState<{ base: DirectorDraft; draft: DirectorDraft } | null>(null);
  const [findings, setFindings] = useState<{ base: DirectorDraft; items: string[] } | null>(null);
  const [message, setMessage] = useState(""),
    [pending, setPending] = useState(false),
    [inspect, setInspect] = useState(false),
    [selectedOnly, setSelectedOnly] = useState(false);
  const abort = useRef<AbortController | null>(null),
    latest = useRef(draft);
  latest.current = draft;
  const index = Math.min(pageIndex, draft.pages.length - 1),
    page = draft.pages[index],
    el = page.elements.find((e) => e.id === selected);
  const key = draftKey(owner, skill, clip),
    bulkKey = draftKey(owner, skill, clip, "bulk");
  const locked = disabled || pending;
  useEffect(() => () => abort.current?.abort(), []);
  function commit(next: DirectorDraft) {
    if (!directorDraftSchema.safeParse(next).success) {
      setMessage("Drawing exceeds supported limits. Adjust the object and try again.");
      return;
    }
    setUndo((u) => [...u.slice(-39), draft]);
    setRedo([]);
    setProposal(null);
    onChange(next);
  }
  function patchPage(p: typeof page) {
    commit(
      replacePages(
        draft,
        draft.pages.map((old, i) => (i === index ? p : old)),
      ),
    );
  }
  function update(next: BoardElement, sort = false) {
    patchPage({
      ...page,
      elements: sort
        ? orderedElements(
            page.elements.map((e) => (e.id === next.id ? next : e)),
            draft.narration,
          )
        : page.elements.map((e) => (e.id === next.id ? next : e)),
    });
  }
  function add(type: string) {
    if (page.elements.length >= 14) return;
    const id = "studio-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
      cue = page.elements.at(-1)?.cue ?? page.anchor;
    const base = { id, cue, color: "blue" as const };
    const e: BoardElement =
      type === "arrow" || type === "line" || type === "brace"
        ? { ...base, type, x1: 100, y1: 350, x2: 300, y2: 350 }
        : type === "rect"
          ? { ...base, type, x: 100, y: 350, w: 200, h: 75 }
          : type === "circle"
            ? { ...base, type, cx: 350, cy: 350, r: 40 }
            : type === "highlight" && el
              ? { ...base, type, target: el.id, style: "underline" }
              : { ...base, type: "text", x: 60, y: 440, text: "New teaching point", size: "md" };
    patchPage({ ...page, elements: [...page.elements, e] });
    setSelected(id);
  }
  const lastFraction = Math.max(
    0,
    ...draft.pages.flatMap((p) =>
      [p.anchor, ...p.elements.map((e) => e.cue)].map((c) => cueFraction(draft.narration, c) ?? 0),
    ),
  );
  const nextPageCue = draft.narration
    .split(/(?<=[။.!?])\s*/u)
    .map((t) => t.trim().slice(0, 90))
    .filter((t) => t && cueFraction(draft.narration, t) !== null)
    .map((anchor) => ({ anchor, fraction: cueFraction(draft.narration, anchor)! }))
    .find((c) => c.fraction > lastFraction);
  async function ask() {
    if (!instruction.trim() || locked) return;
    const controller = new AbortController();
    abort.current = controller;
    setPending(true);
    setMessage("");
    setProposal(null);
    try {
      const result = await studioRequest(
        skill,
        clip,
        {
          action: "edit",
          version,
          draft,
          command: {
            instruction,
            profile,
            ...(selectedOnly && el ? { selection: { page: index, id: el.id } } : {}),
          },
        },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setProposal({ base: draft, draft: result.draft });
        setMessage("Suggestion ready. Compare before applying.");
      }
    } catch (e) {
      if (!controller.signal.aborted)
        setMessage(e instanceof Error ? e.message : "AI editing failed");
    } finally {
      if (abort.current === controller) {
        abort.current = null;
        setPending(false);
      }
    }
  }
  async function aiReview() {
    if (locked) return;
    const controller = new AbortController();
    abort.current = controller;
    setPending(true);
    setMessage("");
    setFindings(null);
    setInspect(true);
    try {
      const result = await studioRequest(
        skill,
        clip,
        { action: "review-quality", version, draft },
        controller.signal,
      );
      if (!controller.signal.aborted) setFindings({ base: draft, items: result.findings });
    } catch (e) {
      if (!controller.signal.aborted)
        setMessage(e instanceof Error ? e.message : "AI review unavailable");
    } finally {
      if (abort.current === controller) {
        abort.current = null;
        setPending(false);
      }
    }
  }
  const drag = useRef<{ id: string; x: number; y: number; scale: number } | null>(null);
  const bounds = el ? shapeOf(el, (id) => page.elements.find((e) => e.id === id)).bbox : undefined;
  return (
    <section className="space-y-3 rounded-lg border p-3" aria-label="Whiteboard Studio">
      <div className="flex flex-wrap gap-2 items-center">
        <h4 className="font-semibold mr-auto">Whiteboard Studio</h4>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={locked || !undo.length}
          onClick={() => {
            setRedo((r) => [...r, draft]);
            onChange(undo.at(-1)!);
            setUndo((u) => u.slice(0, -1));
            setProposal(null);
          }}
        >
          Undo edit
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={locked || !redo.length}
          onClick={() => {
            setUndo((u) => [...u, draft]);
            onChange(redo.at(-1)!);
            setRedo((r) => r.slice(0, -1));
            setProposal(null);
          }}
        >
          Redo edit
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={locked}
          onClick={() => {
            try {
              saveStudioDraft(key, { draft, version });
              setMessage("Draft saved on this browser.");
            } catch {
              setMessage("Could not save draft on this browser.");
            }
          }}
        >
          Save local draft
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={locked}
          onClick={() => {
            const saved = readStudioDraft(key);
            if (saved?.version === version && saved.draft.narration === clip.text)
              commit(saved.draft);
            else setMessage("No matching saved draft for this recording.");
          }}
        >
          Restore local draft
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={locked}
          onClick={() => {
            const saved = readStudioDraft(bulkKey);
            if (saved?.version === version && saved.draft.narration === clip.text)
              commit(saved.draft);
            else setMessage("No matching bulk draft for this recording.");
          }}
        >
          Open bulk draft
        </Button>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <label>
          Page{" "}
          <select
            aria-label="Studio page"
            value={index}
            onChange={(e) => {
              setPage(Number(e.target.value));
              setSelected("");
            }}
          >
            {draft.pages.map((p, i) => (
              <option key={i} value={i}>
                {i + 1}. {p.title}
              </option>
            ))}
          </select>
        </label>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={locked || draft.pages.length >= 12 || !nextPageCue}
          onClick={() => {
            if (!nextPageCue) return;
            commit(
              replacePages(draft, [
                ...draft.pages,
                {
                  title: "Teaching point",
                  anchor: nextPageCue.anchor,
                  elements: [
                    {
                      id: "new-page",
                      type: "text",
                      x: 60,
                      y: 100,
                      text: "Teaching point",
                      cue: "",
                    },
                  ],
                },
              ]),
            );
            setPage(draft.pages.length);
            setSelected("");
          }}
        >
          Add page
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={locked || draft.pages.length === 1}
          onClick={() => {
            const pages = draft.pages.filter((_, i) => i !== index);
            pages[0] = { ...pages[0], anchor: "" };
            commit(replacePages(draft, pages));
            setPage(Math.max(0, index - 1));
            setSelected("");
          }}
        >
          Delete page
        </Button>
      </div>
      <label className="block text-sm">
        Page title
        <input
          disabled={locked}
          className="block w-full rounded border bg-background p-1"
          value={page.title}
          maxLength={80}
          onChange={(e) => {
            if (e.target.value.trim()) patchPage({ ...page, title: e.target.value });
          }}
        />
      </label>
      {index > 0 && (
        <label className="block text-sm">
          Page begins at narration phrase
          <input
            disabled={locked}
            className="block w-full rounded border p-1 bg-background"
            value={page.anchor}
            maxLength={180}
            onChange={(e) => patchPage({ ...page, anchor: e.target.value })}
          />
        </label>
      )}
      <div
        style={palette}
        className="rounded border bg-[#fffefa] touch-none"
        onPointerDown={(e) => {
          if (locked || drawing) return;
          const target = (e.target as Element).closest("[data-studio-object]"),
            id = target?.getAttribute("data-studio-object"),
            obj = page.elements.find((o) => o.id === id);
          if (!obj || obj.type === "highlight") return;
          const svg = e.currentTarget.querySelector("svg");
          if (!svg) return;
          const rect = svg.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          setSelected(obj.id);
          setSelectedOnly(true);
          drag.current = {
            id: obj.id,
            x: e.clientX,
            y: e.clientY,
            scale: Math.min(rect.width / 1000, rect.height / 600),
          };
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d || locked) return;
          const obj = page.elements.find((o) => o.id === d.id);
          if (obj && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 3)
            update(
              moveObject(
                obj,
                Math.round((e.clientX - d.x) / d.scale),
                Math.round((e.clientY - d.y) / d.scale),
              ),
            );
        }}
      >
        <Whiteboard
          items={page.elements.map((el) => ({ el, progress: 1 }))}
          tool={drawing && !locked ? "pen" : "pointer"}
          ink={[]}
          onInk={(stroke) => {
            if (locked || page.elements.length >= 14) return;
            const step = Math.max(1, Math.ceil(stroke.points.length / 40));
            const points = stroke.points
              .filter((_, i) => i % step === 0)
              .slice(0, 40)
              .map(([x, y]) => [Math.max(0, Math.min(1000, x)), Math.max(0, Math.min(600, y))]);
            if (points.length < 2) return;
            const id = "pen-" + Date.now().toString(36);
            patchPage({
              ...page,
              elements: [
                ...page.elements,
                {
                  id,
                  type: "path",
                  points,
                  cue: page.elements.at(-1)?.cue ?? page.anchor,
                  color: "ink",
                },
              ],
            });
            setSelected(id);
            setDrawing(false);
          }}
          onElementClick={(e) => {
            setSelected(e.id);
            setSelectedOnly(true);
          }}
          className="aspect-[5/3]"
        >
          {bounds && (
            <rect
              x={bounds.x - 5}
              y={bounds.y - 5}
              width={Math.max(10, bounds.w + 10)}
              height={Math.max(10, bounds.h + 10)}
              fill="none"
              stroke="#2563eb"
              strokeWidth="2"
              strokeDasharray="6 4"
              pointerEvents="none"
            />
          )}
        </Whiteboard>
      </div>
      <div className="flex flex-wrap gap-1">
        <Button
          type="button"
          size="sm"
          variant={drawing ? "default" : "outline"}
          disabled={locked || page.elements.length >= 14}
          onClick={() => setDrawing((v) => !v)}
        >
          {drawing ? "Finish pen" : "Draw with pen"}
        </Button>
        {["text", "arrow", "line", "brace", "rect", "circle", "highlight"].map((type) => (
          <Button
            type="button"
            key={type}
            size="sm"
            variant="outline"
            disabled={
              locked ||
              page.elements.length >= 14 ||
              (type === "highlight" && (!el || el.type === "highlight"))
            }
            onClick={() => add(type)}
          >
            + {type}
          </Button>
        ))}
      </div>
      <label className="block text-sm">
        Selected object
        <select
          aria-label="Selected object"
          className="block w-full rounded border p-1 bg-background"
          value={el?.id ?? ""}
          onChange={(e) => {
            setSelected(e.target.value);
            setSelectedOnly(!!e.target.value);
          }}
        >
          <option value="">Choose object or click the board</option>
          {page.elements.map((e) => (
            <option key={e.id} value={e.id}>
              {e.type} · {"text" in e ? e.text.slice(0, 65) : e.id}
            </option>
          ))}
        </select>
      </label>
      {el && (
        <div className="space-y-2 rounded border p-2">
          {"text" in el && (
            <label className="block text-sm">
              Object text
              <textarea
                className="block w-full rounded border p-1 bg-background"
                disabled={locked}
                value={el.text}
                maxLength={150}
                onChange={(e) => update({ ...el, text: e.target.value })}
              />
            </label>
          )}
          {"label" in el && (
            <label className="block text-sm">
              Object label
              <input
                className="block w-full rounded border p-1 bg-background"
                disabled={locked}
                value={el.label ?? ""}
                maxLength={100}
                onChange={(e) => update({ ...el, label: e.target.value })}
              />
            </label>
          )}
          <label className="block text-sm">
            Reveal phrase (copy the exact spoken phrase; blank = page start)
            <input
              className="block w-full rounded border p-1 bg-background"
              disabled={locked}
              maxLength={180}
              value={el.cue}
              onChange={(e) => update({ ...el, cue: e.target.value }, true)}
            />
          </label>
          <label>
            Colour{" "}
            <select
              disabled={locked}
              value={el.color ?? "ink"}
              onChange={(e) => update({ ...el, color: e.target.value as BoardColor })}
            >
              {colors.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          {el.type === "highlight" && (
            <label>
              {" "}
              Style{" "}
              <select
                disabled={locked}
                value={el.style}
                onChange={(e) => update({ ...el, style: e.target.value as typeof el.style })}
              >
                {["underline", "circle", "box"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          )}
          <div className="flex flex-wrap gap-1">
            {[
              ["←", -10, 0],
              ["→", 10, 0],
              ["↑", 0, -10],
              ["↓", 0, 10],
            ].map(([label, x, y]) => (
              <Button
                key={String(label)}
                type="button"
                size="sm"
                variant="outline"
                disabled={locked || el.type === "highlight"}
                onClick={() => update(moveObject(el, Number(x), Number(y)))}
              >
                {label}
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={locked || el.type === "highlight"}
              onClick={() => update(resizeObject(el, 0.9))}
            >
              Smaller
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={locked || el.type === "highlight"}
              onClick={() => update(resizeObject(el, 1.1))}
            >
              Larger
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={locked || !deleteObject(page.elements, el.id).length}
              onClick={() => {
                patchPage({ ...page, elements: deleteObject(page.elements, el.id) });
                setSelected("");
              }}
            >
              Delete object
            </Button>
          </div>
        </div>
      )}
      <div className="space-y-2 border-t pt-3">
        <h5 className="font-semibold">AI editing assistant</h5>
        <label className="block text-sm">
          Teaching style (saved per teacher and section on this browser)
          <textarea
            className="block w-full rounded border p-1 bg-background"
            maxLength={2000}
            rows={2}
            value={profile}
            onChange={(e) => setProfile(e.target.value)}
          />
        </label>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            try {
              localStorage.setItem(profileKey(owner, skill), profile);
              setMessage("Teaching style saved on this browser.");
            } catch {
              setMessage("Could not save teaching style.");
            }
          }}
        >
          Save teaching style
        </Button>
        <label className="block text-sm">
          AI editing command
          <textarea
            className="block w-full rounded border bg-background p-1"
            rows={3}
            value={instruction}
            maxLength={1500}
            disabled={locked}
            placeholder="ဒီစာကြောင်းကို မြားနဲ့ရှင်းပြပါ / Make it simpler"
            onChange={(e) => setInstruction(e.target.value)}
          />
        </label>
        <StudioVoiceCommand skill={skill} disabled={locked} onText={setInstruction} />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={selectedOnly}
            onChange={(e) => setSelectedOnly(e.target.checked)}
          />{" "}
          Edit selected object only (choose an object first)
        </label>
        <Button
          type="button"
          disabled={locked || !instruction.trim() || (selectedOnly && !el)}
          onClick={() => void ask()}
        >
          {pending ? "AI editing…" : "Suggest AI edit"}
        </Button>
        {pending && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              abort.current?.abort();
              abort.current = null;
              setPending(false);
              setMessage("AI edit cancelled");
            }}
          >
            Cancel AI edit
          </Button>
        )}
        {proposal && (
          <div className="space-y-2 rounded border p-2">
            <p className="text-sm">
              Current board above · suggested board below. Nothing has been applied.
            </p>
            <div style={palette} className="rounded bg-[#fffefa]">
              {proposal.draft.pages.map((p, i) => (
                <Whiteboard
                  key={i}
                  items={p.elements.map((el) => ({ el, progress: 1 }))}
                  tool="pointer"
                  ink={[]}
                  onInk={() => {}}
                  className="aspect-[5/3]"
                />
              ))}
            </div>
            <Button
              type="button"
              disabled={locked || latest.current !== proposal.base}
              onClick={() => commit(proposal.draft)}
            >
              Apply suggested edit
            </Button>{" "}
            <Button type="button" variant="outline" onClick={() => setProposal(null)}>
              Discard suggestion
            </Button>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2 border-t pt-3">
        <Button
          type="button"
          variant="outline"
          disabled={locked || !duration || !peaks.length}
          onClick={() => {
            const timing = suggestStudioTiming(draft, duration, peaks, legacy);
            if (timing) {
              commit({ ...draft, timing });
              setMessage(
                "Estimated quiet-point timing suggested. Listen and review before approval.",
              );
            } else setMessage("No reliable quiet-point suggestions. Use manual timing.");
          }}
        >
          Suggest MP3 timing
        </Button>
        <Button type="button" variant="outline" onClick={() => setInspect((v) => !v)}>
          Inspect board quality
        </Button>
        <Button type="button" variant="outline" disabled={locked} onClick={() => void aiReview()}>
          AI quality review
        </Button>
      </div>
      {inspect && (
        <div className="text-sm space-y-1">
          <p className="font-medium">Local quality inspection (not a grammar accuracy guarantee)</p>
          {[...directorIssues(draft, skill, clip.text, "whiteboard"), ...studioWarnings(draft)].map(
            (issue, i) => (
              <p key={i}>• {issue}</p>
            ),
          )}
          <p>Review grammar, meaning and audio alignment by listening before approving.</p>
        </div>
      )}
      {findings && (
        <div className="text-sm space-y-1">
          <p className="font-medium">
            AI suggestions {findings.base !== draft ? "(from previous draft)" : ""}
          </p>
          {findings.items.length ? (
            findings.items.map((f, i) => <p key={i}>• {f}</p>)
          ) : (
            <p>No suggestions returned. Teacher review still required.</p>
          )}
        </div>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
