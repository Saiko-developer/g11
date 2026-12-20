import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { DirectorSkill } from "@/lib/classroom/chalk-engine/lesson-director";
import {
  draftKey,
  readProfile,
  readStudioDraft,
  saveStudioDraft,
  studioRequest,
  type StudioClip,
} from "./studio-client";
export function StudioBulkDrafts({
  skill,
  clips,
  owner,
}: {
  skill: DirectorSkill;
  clips: StudioClip[];
  owner: string;
}) {
  const [instruction, setInstruction] = useState(""),
    [limit, setLimit] = useState(3),
    [busy, setBusy] = useState(false),
    [rows, setRows] = useState<{ id: string; order: number; status: string }[]>([]);
  const active = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );
  async function run() {
    if (active.current || !instruction.trim()) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setRows([]);
    try {
      for (const clip of clips.slice(0, limit)) {
        if (controller.signal.aborted) break;
        const key = draftKey(owner, skill, clip, "bulk");
        const previous = readStudioDraft(key);
        if (previous && (!clip.audioVersion || previous.version === clip.audioVersion)) {
          setRows((r) => [
            ...r,
            { id: clip.id, order: clip.order, status: "Existing bulk draft kept" },
          ]);
          continue;
        }
        try {
          const result = await studioRequest(
            skill,
            clip,
            { action: "edit", command: { instruction, profile: readProfile(owner, skill) } },
            controller.signal,
          );
          if (controller.signal.aborted) break;
          saveStudioDraft(key, { version: result.version, draft: result.draft });
          setRows((r) => [
            ...r,
            { id: clip.id, order: clip.order, status: "Draft saved; review individually" },
          ]);
        } catch (e) {
          if (!controller.signal.aborted)
            setRows((r) => [
              ...r,
              {
                id: clip.id,
                order: clip.order,
                status: e instanceof Error ? e.message : "Draft failed",
              },
            ]);
        }
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <details className="rounded border p-2 space-y-2">
      <summary className="cursor-pointer text-sm font-medium">Bulk AI draft editing</summary>
      <p className="text-xs">
        Runs sequentially against approved recordings in this view. Saves separate drafts on this
        browser; never approves. Existing bulk drafts are skipped.
      </p>
      <label className="block text-sm">
        Bulk instruction
        <textarea
          className="block w-full rounded border bg-background p-1"
          rows={2}
          disabled={busy}
          maxLength={1500}
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
        />
      </label>
      <label>
        First recordings{" "}
        <select disabled={busy} value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
          {[3, 6, 12, 24].map((n) => (
            <option key={n} value={n}>
              {Math.min(n, clips.length)} (up to {n})
            </option>
          ))}
        </select>
      </label>
      <Button
        type="button"
        size="sm"
        disabled={busy || !instruction.trim() || !clips.length}
        onClick={() => void run()}
      >
        {busy ? "Preparing drafts…" : "Prepare bulk drafts"}
      </Button>
      {busy && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            active.current?.abort();
            active.current = null;
            setBusy(false);
          }}
        >
          Cancel bulk
        </Button>
      )}
      {rows.map((r) => (
        <p key={r.id} className="text-xs">
          Clip {r.order}: {r.status}
        </p>
      ))}
      <p className="text-xs">
        Open a matching clip in Studio and choose Open bulk draft. Validate and approve only after
        preview.
      </p>
    </details>
  );
}
