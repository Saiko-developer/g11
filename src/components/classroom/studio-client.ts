import { studioDraftSchema, type StudioDraft } from "@/lib/classroom/chalk-engine/studio";
import type { DirectorSkill } from "@/lib/classroom/chalk-engine/lesson-director";
export type StudioClip = {
  id: string;
  order: number;
  text: string;
  narrationHash: string;
  audioApproved: boolean;
  audioVersion?: string;
};
export const studioUrl = (skill: DirectorSkill) =>
  "/api/teaching-script?mode=lesson-director&unit=1&skill=" + skill;
export async function studioRequest(
  skill: DirectorSkill,
  clip: StudioClip,
  body: Record<string, unknown>,
  signal: AbortSignal,
) {
  const controller = new AbortController();
  const combined = AbortSignal.any([signal, controller.signal]);
  const timeout = setTimeout(() => controller.abort(), 100000);
  let rejectAbort: () => void = () => {};
  try {
    const cancelled = new Promise<never>((_, reject) => {
      rejectAbort = () => reject(Error("Studio request cancelled or timed out"));
      if (combined.aborted) rejectAbort();
      else combined.addEventListener("abort", rejectAbort, { once: true });
    });
    const network = async () => {
      const r = await fetch(studioUrl(skill), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: combined,
        body: JSON.stringify({
          mode: "whiteboard",
          clip: clip.id,
          hash: clip.narrationHash,
          ...body,
        }),
      });
      return { r, result: await r.json() };
    };
    const { r, result } = await Promise.race([network(), cancelled]);
    if (!r.ok)
      throw Error(
        [
          result.error,
          ...(Array.isArray(result.attempts)
            ? result.attempts.map(
                (a: { provider: string; reason: string }) => a.provider + ": " + a.reason,
              )
            : []),
        ]
          .filter(Boolean)
          .join(" · ") || "Studio request failed",
      );
    return result;
  } finally {
    clearTimeout(timeout);
    combined.removeEventListener("abort", rejectAbort);
  }
}
export const profileKey = (owner: string, skill: DirectorSkill) =>
  JSON.stringify(["saya-studio-profile-v1", owner, skill]);
export const draftKey = (owner: string, skill: DirectorSkill, clip: StudioClip, kind = "manual") =>
  JSON.stringify(["saya-studio-draft-v1", owner, skill, clip.id, clip.narrationHash, kind]);
export function readStudioDraft(key: string): StudioDraft | undefined {
  try {
    const parsed = studioDraftSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? "null"));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
export function saveStudioDraft(key: string, value: StudioDraft) {
  localStorage.setItem(key, JSON.stringify(studioDraftSchema.parse(value)));
}
export function readProfile(owner: string, skill: DirectorSkill) {
  try {
    return (localStorage.getItem(profileKey(owner, skill)) ?? "").slice(0, 2000);
  } catch {
    return "";
  }
}
