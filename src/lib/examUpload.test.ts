import { expect, it } from "vitest";
import { examUploadError, fileToDataUrl } from "./examUpload";

it("rejects unsupported extensions, including inherited object properties", async () => {
  for (const name of ["paper.txt", "paper.constructor"]) {
    const file = new File(["question"], name);
    expect(examUploadError(file)).toMatch(/JPEG, PNG, PDF or DOCX/);
    await expect(fileToDataUrl(file)).rejects.toThrow(/JPEG, PNG, PDF or DOCX/);
  }
});

it("uses the selected format's media type when the browser reports a generic type", async () => {
  const file = new File(["%PDF-1.4"], "exam.PDF", { type: "application/octet-stream" });
  expect(await fileToDataUrl(file)).toMatch(/^data:application\/pdf;base64,/);
});
