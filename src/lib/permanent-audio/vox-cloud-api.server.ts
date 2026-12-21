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

export class VoxCloudLengthError extends VoxCloudError {}

export async function readAudioBytes(source: Request | Response, limit: number) {
  if (!source.body) throw Error("Audio response is empty");
  const reader = source.body.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > limit) throw Error("Audio exceeds the allowed size");
      chunks.push(next.value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function spaceFetch(
  path: string,
  phase: string,
  signal: AbortSignal,
  init: RequestInit = {},
) {
  const headers = new Headers(init.headers);
  const token = process.env.HF_TOKEN?.trim();
  if (token) headers.set("Authorization", "Bearer " + token);
  try {
    return await fetch(API + path, { ...init, headers, signal, redirect: "manual" });
  } catch {
    throw new VoxCloudError(
      signal.aborted
        ? `VoxCPM2 timed out during ${phase}. Resume checks stored audio.`
        : `VoxCPM2 connection failed during ${phase}. Resume checks stored audio.`,
    );
  }
}

function lengthRejection(message: string) {
  return /target text is too long|input is too long for the model|exceed(?:s|ed)? (?:the )?(?:character|token) limit|目标文本过长|输入超出模型处理上限/i.test(
    message,
  );
}

async function readEvents(response: Response) {
  if (!response.body) throw new VoxCloudError("VoxCPM2 returned no queue events.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) throw new VoxCloudError("VoxCPM2 ended the queue without returning audio.");
      buffer += decoder.decode(next.value, { stream: true });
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
          if (lengthRejection(data))
            throw new VoxCloudLengthError("VoxCPM2 rejected the input length.");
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
  } catch (error) {
    if (error instanceof VoxCloudError) throw error;
    throw new VoxCloudError(
      "VoxCPM2 lost the queue response after accepting a request. Resume checks stored audio.",
    );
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
  const response = await spaceFetch("/upload", "reference upload", signal, {
    method: "POST",
    body: form,
  });
  if (!response.ok)
    throw new VoxCloudError("VoxCPM2 could not accept the selected reference audio.");
  const paths: unknown = await response.json();
  const path: unknown = Array.isArray(paths) ? paths[0] : null;
  if (typeof path !== "string" || !/^\/tmp\/gradio\/[a-zA-Z0-9/_-]+\.(?:wav|mp3)$/.test(path))
    throw new VoxCloudError("VoxCPM2 returned an invalid reference path.");
  return { path, meta: { _type: "gradio.FileData" } };
}

// Only probe validated, provider-issued file paths. A failed HEAD is not
// evidence that generation failed: callers simply upload a fresh reference.
export async function voxReferenceAvailable(
  reference: Awaited<ReturnType<typeof uploadVoxReference>>,
  signal: AbortSignal,
) {
  if (!/^\/tmp\/gradio\/[a-zA-Z0-9/_-]+\.(?:wav|mp3)$/.test(reference.path)) return false;
  try {
    const response = await spaceFetch("/file=" + reference.path, "reference check", signal, { method: "HEAD" });
    return response.ok && (response.headers.get("content-type") ?? "").startsWith("audio/");
  } catch {
    return false;
  }
}

export type VoxCloudPhase = "submission" | "queue" | "download";
export async function generateVoxCloudAudio(
  text: string,
  instruction: string,
  reference: Awaited<ReturnType<typeof uploadVoxReference>> | null,
  signal: AbortSignal,
  onPhase?: (phase: VoxCloudPhase) => void,
) {
  onPhase?.("submission");
  const request = await spaceFetch("/call/v2/generate", "submission", signal, {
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
    if (request.status === 413) throw new VoxCloudLengthError("VoxCPM2 rejected the input length.");
    if (request.status === 400 || request.status === 422) {
      const message = await readAudioBytes(request, 65536).catch(() => null);
      if (message && lengthRejection(new TextDecoder().decode(message)))
        throw new VoxCloudLengthError("VoxCPM2 rejected the input length.");
    }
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
  const ticket: unknown = await request.json().catch(() => null);
  const id =
    typeof ticket === "object" && ticket ? (ticket as { event_id?: string }).event_id : undefined;
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id))
    throw new VoxCloudError("VoxCPM2 returned an invalid queue ticket.");

  // Once accepted, never repeat the POST after a transport error or timeout.
  onPhase?.("queue");
  const events = await spaceFetch("/call/generate/" + id, "queue lookup", signal);
  if (!events.ok) throw new VoxCloudError(`VoxCPM2 queue failed (HTTP ${events.status}).`);
  const path = await readEvents(events);
  onPhase?.("download");
  const audio = await spaceFetch(path, "audio download", signal);
  if (!audio.ok) throw new VoxCloudError(`VoxCPM2 audio download failed (HTTP ${audio.status}).`);
  try {
    return await readAudioBytes(audio, 4 * 1024 * 1024);
  } catch {
    throw new VoxCloudError("VoxCPM2 audio download was interrupted or exceeded the size limit.");
  }
}
