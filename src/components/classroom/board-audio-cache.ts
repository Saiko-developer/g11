// Account-scoped, versioned cache for approved Grade 12 board audio.
// A cache hit is usable only after the server confirms the current publication.
const PREFIX = "saya-approved-board-audio-v1:";
const MAX_ENTRIES = 64;
const MAX_BYTES = 2 * 1024 * 1024;
let epoch = 0;
let writes: Promise<void> = Promise.resolve();

type Key = { userId: string; lessonId: string; version: string; cursor: number };
function cacheName(key: Key) { return PREFIX + key.userId; }
function cacheKey(key: Key) {
  return new URL("/__local_board_audio/" + encodeURIComponent(key.lessonId) + "/" +
    encodeURIComponent(key.version) + "/" + key.cursor, location.origin).href;
}
export async function readBoardAudio(key: Key): Promise<Blob | null> {
  try {
    if (typeof caches === "undefined") return null;
    const generation = epoch;
    const cache = await caches.open(cacheName(key));
    const response = await cache.match(cacheKey(key));
    if (!response || generation !== epoch) return null;
    const blob = await response.blob();
    return generation === epoch && blob.type === "audio/mpeg" &&
      blob.size > 0 && blob.size <= MAX_BYTES ? blob : null;
  } catch { return null; }
}
export function rememberBoardAudio(key: Key, blob: Blob, signal: AbortSignal): Promise<void> {
  if (typeof caches === "undefined" || signal.aborted || blob.type !== "audio/mpeg" ||
      blob.size === 0 || blob.size > MAX_BYTES) return Promise.resolve();
  const generation = epoch;
  const task = writes.then(async () => {
    if (signal.aborted || generation !== epoch) return;
    const cache = await caches.open(cacheName(key));
    if (signal.aborted || generation !== epoch) return;
    const url = cacheKey(key);
    // FIFO eviction; cache failures must never interrupt classroom playback.
    const keys = await cache.keys();
    if (!keys.some(entry => entry.url === url)) {
      for (const entry of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES + 1)))
        await cache.delete(entry);
    }
    if (signal.aborted || generation !== epoch) return;
    await cache.put(url, new Response(blob, { headers: { "Content-Type": "audio/mpeg" } }));
    if (signal.aborted || generation !== epoch) await cache.delete(url);
  }).catch(() => {});
  writes = task;
  return task;
}
export async function clearBoardAudio(): Promise<void> {
  epoch++;
  try {
    await writes;
    if (typeof caches === "undefined") return;
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(PREFIX)).map(name => caches.delete(name)));
  } catch { /* Cache storage may be disabled. */ }
}
