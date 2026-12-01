const SPACE = "https://openbmb-voxcpm-demo.hf.space";
const API = SPACE + "/gradio_api";

export class VoxCloudError extends Error {
  constructor(
    message: string,
    readonly retryable = false,
    readonly backoff = 0,
  ) {
    super(message);
  }
}

export async function readAudioBytes(source: Request | Response, limit: number) {
  if (!source.body) throw Error("Audio response is empty");
  let size = 0;
  const stream = source.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > limit) throw Error("Audio exceeds the allowed size");
        controller.enqueue(chunk);
      },
    }),
  );
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function spaceFetch(path: string, signal: AbortSignal, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const token = process.env.HF_TOKEN?.trim();
  if (token) headers.set("Authorization", "Bearer " + token);
  return fetch(API + path, { ...init, headers, signal, redirect: "error" });
}

async function readEvents(response: Response) {
  if (!response.body) throw new VoxCloudError("VoxCPM2 returned no queue events.");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) throw new VoxCloudError("VoxCPM2 ended the queue without returning audio.");
      buffer += next.value;
      if (buffer.length > 65536)
        throw new VoxCloudError("VoxCPM2 returned an invalid queue response.");
      let boundary: RegExpExecArray | null;
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        const event = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        const kind = /^event:\s*(\w+)/m.exec(event)?.[1];
        if (kind !== "complete" && kind !== "error") continue;
        const data = event
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        if (kind === "error") {
          if (
            /backend is busy|queue is full|too many requests|already have a generation/i.test(data)
          )
            throw new VoxCloudError(
              "VoxCPM2 is busy. The cloud queue will wait before trying again.",
              true,
              20,
            );
          throw new VoxCloudError(
            "VoxCPM2 failed to generate audio. Check the script and reference before retrying.",
          );
        }
        const payload: unknown = JSON.parse(data);
        const audio = Array.isArray(payload) ? payload[0] : null;
        const url = typeof audio?.url === "string" ? audio.url : "";
        if (
          !url.startsWith(API + "/file=/tmp/gradio/") ||
          !/^\/file=\/tmp\/gradio\/[a-zA-Z0-9/_-]+\.(?:wav|mp3)$/.test(url.slice(API.length))
        )
          throw new VoxCloudError("VoxCPM2 returned an unexpected audio location.");
        return url.slice(API.length);
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export async function uploadVoxReference(
  bytes: Uint8Array<ArrayBuffer>,
  format: "wav" | "mp3",
  signal: AbortSignal,
) {
  const form = new FormData();
  const contentType = format === "wav" ? "audio/wav" : "audio/mpeg";
  form.set("files", new Blob([bytes], { type: contentType }), "reference." + format);
  const response = await spaceFetch("/upload", signal, { method: "POST", body: form });
  if (!response.ok)
    throw new VoxCloudError("VoxCPM2 could not accept the selected reference audio.");
  const paths: unknown = await response.json();
  const path: unknown = Array.isArray(paths) ? paths[0] : null;
  if (typeof path !== "string" || !/^\/tmp\/gradio\/[a-zA-Z0-9/_-]+\.(?:wav|mp3)$/.test(path))
    throw new VoxCloudError("VoxCPM2 returned an invalid reference path.");
  return { path, meta: { _type: "gradio.FileData" } };
}

export async function generateVoxCloudAudio(
  text: string,
  instruction: string,
  reference: Awaited<ReturnType<typeof uploadVoxReference>> | null,
  signal: AbortSignal,
) {
  const request = await spaceFetch("/call/v2/generate", signal, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text_input: text,
      control_instruction: instruction,
      reference_wav_path_input: reference,
      use_prompt_text: false,
      prompt_text_input: "",
      cfg_value_input: 2.0,
      do_normalize: false,
      denoise: false,
    }),
  });
  if (!request.ok) {
    if (request.status === 429) {
      const value = request.headers.get("Retry-After");
      const seconds =
        value && /^\d+$/.test(value)
          ? Number(value)
          : value
            ? Math.ceil((Date.parse(value) - Date.now()) / 1000)
            : NaN;
      throw new VoxCloudError(
        "VoxCPM2 rate limit reached.",
        true,
        Number.isFinite(seconds) ? Math.min(3600, Math.max(2, seconds)) : 30,
      );
    }
    throw new VoxCloudError(
      `VoxCPM2 submission failed (HTTP ${request.status}).`,
      false,
      request.status >= 500 ? 30 : 0,
    );
  }
  const { event_id: id } = (await request.json()) as { event_id?: string };
  if (!id || !/^[a-zA-Z0-9_-]{1,128}$/.test(id))
    throw new VoxCloudError("VoxCPM2 returned an invalid queue ticket.");

  // Once accepted, never repeat the POST after a transport error or timeout.
  const events = await spaceFetch("/call/generate/" + id, signal);
  if (!events.ok) throw new VoxCloudError(`VoxCPM2 queue failed (HTTP ${events.status}).`);
  const audio = await spaceFetch(await readEvents(events), signal);
  if (!audio.ok) throw new VoxCloudError(`VoxCPM2 audio download failed (HTTP ${audio.status}).`);
  return readAudioBytes(audio, 4 * 1024 * 1024);
}
