/* global ASSETS, AUDIO, VERSION */
const prefix = "academy-static-v2-";
const current = prefix + VERSION;
const shell = "/offline-shell.html";
const supportedRoute =
  /^\/(?:|grade-11(?:\/\d+(?:\/(?:reading|grammar|listening|speaking|writing|vocabulary))?)?|grade-12|practice\/\d+(?:\/(?:reading|grammar|listening|speaking|writing|vocabulary))?|exam-builder|mock-exam\/\d+|progress|class|classroom(?:s|\/\d+))\/?$/;

function assetKey(path) {
  return path + "?__academy_revision=" + ASSETS[path];
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const previous = (await caches.keys()).filter(
        (key) => key.startsWith(prefix) && key !== current,
      );
      const cache = await caches.open(current);
      const files = Object.keys(ASSETS);
      for (let offset = 0; offset < files.length; offset += 6) {
        await Promise.all(
          files.slice(offset, offset + 6).map(async (path) => {
            const key = assetKey(path);
            if (await cache.match(key)) return;
            for (const name of previous) {
              const hit = await (await caches.open(name)).match(key);
              if (hit) return cache.put(key, hit);
            }
            const response = await fetch(path, {
              credentials: "omit",
              cache: "reload",
              redirect: "error",
            });
            if (
              !response.ok ||
              (path !== shell && response.headers.get("content-type")?.includes("text/html"))
            ) {
              throw Error("Could not prepare " + path);
            }
            await cache.put(key, response);
          }),
        );
      }
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter(
        (key) =>
          (key.startsWith(prefix) && key !== current) ||
          ["pages", "academy-textbook-pages-v1", "assets"].includes(key) ||
          key.startsWith("workbox-precache-"),
      );
      await Promise.all(old.map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "academy-audio-status") {
    const url = new URL(event.data.source, self.location.origin);
    if (url.origin !== self.location.origin || !Object.hasOwn(AUDIO, url.pathname)) {
      event.ports[0]?.postMessage(false);
      return;
    }
    event.waitUntil(
      caches.open("academy-public-audio-v2").then(async (cache) => {
        event.ports[0]?.postMessage(!!(await cache.match(audioKey(url.pathname))));
      }),
    );
    return;
  }
  if (event.data === "academy-textbook-status") {
    event.waitUntil(
      caches.open(current).then(async (cache) => {
        const keys = new Set((await cache.keys()).map((request) => request.url));
        event.ports[0]?.postMessage(
          Object.keys(ASSETS).every((path) =>
            keys.has(new URL(assetKey(path), self.location.origin).href),
          ),
        );
      }),
    );
  }
});

const audioRequests = new Map();
const audioKey = (path) => path + "?__academy_revision=" + AUDIO[path];
async function publicAudio(request, path) {
  const key = audioKey(path);
  const cache = await caches.open("academy-public-audio-v2");
  let hit = await cache.match(key);
  if (!hit) {
    if (!audioRequests.has(key)) {
      audioRequests.set(
        key,
        (async () => {
          const response = await fetch(path, { credentials: "omit", redirect: "error" });
          if (
            response.status !== 200 ||
            !response.headers.get("content-type")?.startsWith("audio/")
          )
            return;
          try {
            const old = await cache.keys();
            for (const entry of old.filter((entry) => new URL(entry.url).pathname === path))
              await cache.delete(entry);
            for (const entry of old.slice(0, Math.max(0, old.length - 11)))
              await cache.delete(entry);
            await cache.put(key, response.clone());
          } catch {
            /* Playback continues when optional audio storage is full. */
          }
          return response;
        })().finally(() => audioRequests.delete(key)),
      );
    }
    const response = await audioRequests.get(key);
    if (!response) return fetch(request);
    hit = response.clone();
  }
  const range = request.headers.get("range");
  if (!range) return hit;
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  const blob = await hit.blob();
  if (!match || (!match[1] && !match[2])) return new Response(null, { status: 416 });
  const start = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(blob.size - 1, Number(match[2])) : blob.size - 1;
  if (start > end)
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": "bytes */" + blob.size },
    });
  return new Response(blob.slice(start, end + 1, blob.type), {
    status: 206,
    headers: {
      "Accept-Ranges": "bytes",
      "Content-Length": String(end - start + 1),
      "Content-Range": `bytes ${start}-${end}/${blob.size}`,
      "Content-Type": blob.type,
    },
  });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && supportedRoute.test(url.pathname)) {
    event.respondWith(
      fetch(request).catch(
        async () => (await (await caches.open(current)).match(assetKey(shell))) ?? Response.error(),
      ),
    );
  } else if (Object.hasOwn(AUDIO, url.pathname)) {
    event.respondWith(publicAudio(request, url.pathname).catch(() => fetch(request)));
  } else if (Object.hasOwn(ASSETS, url.pathname) && !request.headers.has("range")) {
    event.respondWith(
      (async () =>
        (await (await caches.open(current)).match(assetKey(url.pathname))) ?? fetch(request))(),
    );
  }
});
