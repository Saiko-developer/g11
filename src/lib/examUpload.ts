/**
 * Tiny event bridge between the landing-page "Upload Exam Paper" button and the
 * Sayar Owl chatbox. Keeps the two components decoupled — the button just
 * announces the picked file, the chat widget listens and opens itself.
 */
export const EXAM_UPLOAD_EVENT = "saya-owl:exam-upload";

export const EXAM_UPLOAD_ACCEPT = ".jpg,.jpeg,.png,.pdf,.docx,image/jpeg,image/png,application/pdf";

export const EXAM_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
const formats = new Map([
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["pdf", "application/pdf"],
  ["docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
]);

export function examUploadMediaType(file: File) {
  return formats.get(file.name.split(".").pop()?.toLowerCase() ?? "") ?? "";
}

export function examUploadError(file: File): string | null {
  const expected = examUploadMediaType(file);
  if (!expected || (file.type && file.type !== "application/octet-stream" && file.type !== expected)) {
    return "Choose a JPEG, PNG, PDF or DOCX exam paper.";
  }
  if (file.size === 0 || file.size > EXAM_UPLOAD_MAX_BYTES) {
    return "Choose a nonempty exam paper up to 10 MB.";
  }
  return null;
}

export const EXAM_UPLOAD_MESSAGE =
  "I've uploaded my exam paper! Let's revise and practice it together.";

export function emitExamUpload(file: File) {
  window.dispatchEvent(new CustomEvent<File>(EXAM_UPLOAD_EVENT, { detail: file }));
}

export function onExamUpload(handler: (file: File) => void) {
  const listener = (e: Event) => handler((e as CustomEvent<File>).detail);
  window.addEventListener(EXAM_UPLOAD_EVENT, listener);
  return () => window.removeEventListener(EXAM_UPLOAD_EVENT, listener);
}

export function fileToDataUrl(file: File): Promise<string> {
  const error = examUploadError(file);
  if (error) return Promise.reject(new Error(error));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the selected file"));
    reader.readAsDataURL(file.slice(0, file.size, examUploadMediaType(file)));
  });
}
