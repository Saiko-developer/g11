export const forbiddenGrade12Speech = /[:"()[\]{}/-]/u;
export function grade12SpokenText(text: string) {
  return text
    .replace(/\*\*/gu, "")
    .replace(/[-‐‑]/gu, " ")
    .replace(/[:/]/gu, "၊ ")
    .replace(/["()[\]{}]/gu, "")
    .replace(/[ \t]+/gu, " ")
    .trim();
}
