import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { Readable } from "node:stream";
import { definePlugin } from "nitro";

export default definePlugin((app) => {
  const fetch = app.fetch;
  app.fetch = async (request) => {
    const pathname = new URL(request.url).pathname;
    const range = request.headers.get("range");
    const match = /^bytes=(\d*)-(\d*)$/.exec(range ?? "");
    if (
      request.method !== "GET" ||
      !/^\/audio\/[\w/-]+\.mp3$/.test(pathname) ||
      !match ||
      (!match[1] && !match[2]) ||
      request.headers.has("if-range")
    ) {
      return fetch(request);
    }

    const path = resolve(".output/public", `.${pathname}`);
    const file = await stat(path).catch(() => undefined);
    if (!file?.isFile()) return fetch(request);

    const size = file.size;
    const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
    if (start > end || start >= size) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }

    const stream = Readable.toWeb(createReadStream(path, { start, end }));
    return new Response(stream as ReadableStream<Uint8Array>, {
      status: 206,
      headers: {
        "Accept-Ranges": "bytes",
        "Content-Length": String(end - start + 1),
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Content-Type": "audio/mpeg",
      },
    });
  };
});
