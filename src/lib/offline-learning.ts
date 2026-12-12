// Explicitly scoped snapshots of previously authorized learning content.
const PREFIX = "saya-offline-learning-v1:";
const MAX_AGE = 7 * 86400000;
const MAX_CHARS = 500000;
const MAX_TOTAL_CHARS = 2000000;
const MAX_ITEMS = 80;
function key(uid: string, name: string) { return PREFIX + uid + ":" + name; }
export function readLearning<T>(uid: string, name: string): T | undefined {
  if (!uid) return;
  try {
    const raw = localStorage.getItem(key(uid, name));
    if (!raw) return;
    const entry = JSON.parse(raw) as { at: number; data: T };
    if (Date.now() - entry.at > MAX_AGE || Date.now() < entry.at) return;
    return entry.data;
  } catch { return; }
}
export function saveLearning<T>(uid: string, name: string, data: T) {
  if (!uid) return;
  try {
    const value = JSON.stringify({ at: Date.now(), data });
    if (value.length > MAX_CHARS) return;
    const target = key(uid, name);
    const entries: { key: string; at: number; size: number }[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(PREFIX) || k === target) continue;
      const raw = localStorage.getItem(k) ?? "";
      let at = 0;
      try { at = Number(JSON.parse(raw).at) || 0; } catch {}
      entries.push({ key: k, at, size: raw.length });
    }
    entries.sort((a,b) => a.at - b.at);
    let total = entries.reduce((sum, e) => sum + e.size, value.length);
    while (entries.length && (entries.length >= MAX_ITEMS || total > MAX_TOTAL_CHARS || Date.now() - entries[0].at > MAX_AGE)) {
      const old = entries.shift()!;
      localStorage.removeItem(old.key);
      total -= old.size;
    }
    localStorage.setItem(target, value);
  } catch { /* Storage unavailable or full; online use remains available. */ }
}
export function clearLearning() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) localStorage.removeItem(k);
    }
  } catch { /* Storage unavailable. */ }
}
export async function learningRead<T>(uid: string, name: string, load: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const cached = readLearning<T>(uid, name);
    if (cached !== undefined) return cached;
    throw Error("Open this learning content online first.");
  }
  const data = await load();
  saveLearning(uid, name, data);
  return data;
}
