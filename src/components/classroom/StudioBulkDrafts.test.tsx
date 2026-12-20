import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { StudioBulkDrafts } from "./StudioBulkDrafts";
import { draftKey, readStudioDraft, saveStudioDraft } from "./studio-client";
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});
it("generates separate bulk drafts sequentially, retains prior drafts and never approves", async () => {
  const clips = [1, 2, 3].map((order) => ({
    id: "clip-" + order,
    order,
    text: "Approved script " + order,
    narrationHash: "hash-" + order,
    audioApproved: true,
    audioVersion: "v" + order,
  }));
  const draft = (i: number) => ({
    narration: clips[i - 1].text,
    pages: [
      {
        title: "Board",
        anchor: "",
        elements: [
          { type: "text" as const, id: "source", cue: "", x: 50, y: 80, text: "Teaching point" },
        ],
      },
    ],
  });
  saveStudioDraft(draftKey("teacher", "reading", clips[0], "bulk"), {
    draft: draft(1),
    version: "v1",
  });
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    expect(body.action).toBe("edit");
    const i = Number(body.clip.split("-")[1]);
    return Response.json({ draft: draft(i), version: "v" + i });
  });
  vi.stubGlobal("fetch", fetcher);
  render(<StudioBulkDrafts skill="reading" clips={clips} owner="teacher" />);
  const details = screen.getByText("Bulk AI draft editing").closest("details")!;
  details.open = true;
  fireEvent.change(screen.getByLabelText("Bulk instruction"), {
    target: { value: "Simplify boards" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Prepare bulk drafts" }));
  await waitFor(() =>
    expect(screen.getByText("Clip 3: Draft saved; review individually")).toBeInTheDocument(),
  );
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(readStudioDraft(draftKey("teacher", "reading", clips[2], "bulk"))).toEqual({
    draft: draft(3),
    version: "v3",
  });
  expect(readStudioDraft(draftKey("another-teacher", "reading", clips[2], "bulk"))).toBeUndefined();
});
