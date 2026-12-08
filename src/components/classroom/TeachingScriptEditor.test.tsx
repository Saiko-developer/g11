import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TeachingScriptEditor } from "./TeachingScriptEditor";

afterEach(() => vi.unstubAllGlobals());

it("loads a Gemini batch into the existing add form and saves each clip explicitly in order", async () => {
  const saved: string[] = [];
  const boardRequested = vi.fn();
  const fetchDraft = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith("/api/teaching-script")) {
      expect(JSON.parse(String(init?.body))).toEqual({ focus: "Paragraph one", modelChoice: "hydrogen" });
      return Response.json({ clips: ["ပထမအပိုင်းပါ။", "ဒုတိယအပိုင်းပါ။"] });
    }
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      expect(body.action).toBe("add-script");
      saved.push(body.script);
      return Response.json({ ok: true, id: `clip-${saved.length}` });
    }
    return Response.json({ clips: [] });
  });
  vi.stubGlobal("fetch", fetchDraft);
  render(
    <TeachingScriptEditor
      editable
      scope={{ grade: 12, unit: 5, section: "reading" }}
      onGeminiClipSaved={boardRequested}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Generate with AI" }));
  fireEvent.change(screen.getByLabelText("Textbook portion for Gemini"), {
    target: { value: "Paragraph one" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Generate with Gemini" }));
  const textarea = await screen.findByDisplayValue("ပထမအပိုင်းပါ။");
  expect(saved).toEqual([]);
  expect(boardRequested).not.toHaveBeenCalled();
  fireEvent.change(textarea, { target: { value: "ပြင်ထားတဲ့ ပထမအပိုင်းပါ။" } });
  fireEvent.click(screen.getByRole("button", { name: "Save clip" }));
  await screen.findByDisplayValue("ဒုတိယအပိုင်းပါ။");
  await waitFor(() => expect(screen.getByRole("button", { name: "Save clip" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Save clip" }));
  await waitFor(() => expect(saved).toEqual(["ပြင်ထားတဲ့ ပထမအပိုင်းပါ။", "ဒုတိယအပိုင်းပါ။"]));
  expect(boardRequested.mock.calls).toEqual([["clip-1"], ["clip-2"]]);
});

it("pauses an active Gemini request, resumes with a fresh request, and regenerates the current draft", async () => {
  let firstSignal: AbortSignal | undefined;
  const generations: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (!url.startsWith("/api/teaching-script")) return Response.json({ clips: [] });
      generations.push(JSON.parse(String(init?.body)));
      if (generations.length === 1) {
        firstSignal = init?.signal ?? undefined;
        await new Promise<void>((_, reject) =>
          firstSignal?.addEventListener("abort", () => reject(new Error("Aborted"))),
        );
      }
      return Response.json({
        clips: generations.length === 2 ? ["First draft", "Second draft"] : ["Regenerated draft"],
      });
    }),
  );
  render(<TeachingScriptEditor editable scope={{ grade: 12, unit: 5, section: "reading" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Generate with AI" }));
  fireEvent.click(screen.getByRole("button", { name: "Generate with Gemini" }));
  fireEvent.click(screen.getByRole("button", { name: "Pause generation" }));
  expect(firstSignal?.aborted).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Resume generation" }));
  await screen.findByDisplayValue("First draft");
  fireEvent.click(screen.getByRole("button", { name: "Regenerate draft clip" }));
  await screen.findByDisplayValue("Regenerated draft");
  expect(generations).toEqual([{ focus: "", modelChoice: "hydrogen" }, { focus: "", modelChoice: "hydrogen" }, { focus: "", revise: "First draft", modelChoice: "hydrogen" }]);
  expect(screen.getByText(/2 draft clips left/)).toBeVisible();
});


it("shows a separate AI entry point and keeps manual entry independent", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ clips: [] })));
  render(<TeachingScriptEditor editable scope={{ grade: 12, unit: 4, section: "reading" }} />);
  expect(screen.getByRole("button", { name: "Generate with AI" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Add clip" }));
  expect(screen.getByLabelText("New clip narration")).toBeVisible();
  expect(screen.queryByLabelText("Textbook portion for Gemini")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(screen.getByRole("button", { name: "Generate with AI" }));
  expect(screen.getByLabelText("AI model")).toHaveValue("auto");
  expect(screen.getByLabelText("Textbook portion for Gemini")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Save clip" })).toBeNull();
});


it("retains completed exercise batches and retries only the failed offset", async () => {
  const offsets: number[] = [];
  let fail = true;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (!url.startsWith("/api/teaching-script")) return Response.json({ clips: [] });
    const body = JSON.parse(String(init?.body));
    offsets.push(body.batchOffset);
    if (body.batchOffset === 0) return Response.json({ clips: ["First draft"], completedQuestions: 2, totalQuestions: 3, nextOffset: 2 });
    if (fail) return Response.json({ error: "Busy" }, { status: 503 });
    return Response.json({ clips: ["Last draft"], completedQuestions: 3, totalQuestions: 3, nextOffset: null });
  }));
  render(<TeachingScriptEditor editable scope={{ grade: 12, unit: 4, section: "reading" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Generate with AI" }));
  fireEvent.change(screen.getByLabelText("Textbook portion for Gemini"), { target: { value: "Exercise A" } });
  fireEvent.click(screen.getByRole("button", { name: "Generate with Gemini" }));
  await screen.findByText(/No new clips were saved/);
  fail = false;
  fireEvent.click(screen.getByRole("button", { name: "Regenerate with Gemini" }));
  await screen.findByDisplayValue("First draft");
  expect(offsets).toEqual([0, 2, 2, 2, 2]);
  expect(screen.getByText(/2 draft clips left/)).toBeVisible();
});


it("tries all three models in order in automatic mode and permits direct model selection", async () => {
  const attempts: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (!url.startsWith("/api/teaching-script")) return Response.json({ clips: [] });
    const body = JSON.parse(String(init?.body));
    attempts.push(body.modelChoice);
    return body.modelChoice === "flash35" ? Response.json({ clips: ["Draft"], modelId: "configured-flash" }) : Response.json({ error: "Unavailable" }, { status: 503 });
  }));
  render(<TeachingScriptEditor editable scope={{ grade: 12, unit: 4, section: "reading" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Generate with AI" }));
  fireEvent.click(screen.getByRole("button", { name: "Generate with Gemini" }));
  await screen.findByDisplayValue("Draft");
  expect(attempts).toEqual(["hydrogen", "flash38", "flash35"]);
  fireEvent.change(screen.getByLabelText("AI model"), { target: { value: "flash35" } });
  fireEvent.click(screen.getByRole("button", { name: "Regenerate draft clip" }));
  await waitFor(() => expect(attempts).toEqual(["hydrogen", "flash38", "flash35", "flash35"]));
});
