import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TeachingScriptEditor } from "./TeachingScriptEditor";

afterEach(() => vi.unstubAllGlobals());

it("loads a Gemini batch into the existing add form and saves each clip explicitly in order", async () => {
  const saved: string[] = [];
  const fetchDraft = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith("/api/teaching-script")) {
      expect(JSON.parse(String(init?.body))).toEqual({ focus: "Paragraph one" });
      return Response.json({ clips: ["ပထမအပိုင်းပါ။", "ဒုတိယအပိုင်းပါ။"] });
    }
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      expect(body.action).toBe("add-script");
      saved.push(body.script);
      return Response.json({ ok: true });
    }
    return Response.json({ clips: [] });
  });
  vi.stubGlobal("fetch", fetchDraft);
  render(<TeachingScriptEditor editable scope={{ grade: 12, unit: 5, section: "reading" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Add clip" }));
  fireEvent.change(screen.getByLabelText("Textbook portion for Gemini"), {
    target: { value: "Paragraph one" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Generate with Gemini" }));
  const textarea = await screen.findByDisplayValue("ပထမအပိုင်းပါ။");
  expect(saved).toEqual([]);
  fireEvent.change(textarea, { target: { value: "ပြင်ထားတဲ့ ပထမအပိုင်းပါ။" } });
  fireEvent.click(screen.getByRole("button", { name: "Save clip" }));
  await screen.findByDisplayValue("ဒုတိယအပိုင်းပါ။");
  await waitFor(() => expect(screen.getByRole("button", { name: "Save clip" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Save clip" }));
  await waitFor(() => expect(saved).toEqual(["ပြင်ထားတဲ့ ပထမအပိုင်းပါ။", "ဒုတိယအပိုင်းပါ။"]));
});
