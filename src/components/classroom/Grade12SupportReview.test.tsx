import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { Grade12SupportReview } from "./Grade12SupportReview";

afterEach(() => vi.unstubAllGlobals());

it("automatically drafts notes from submitted clips and leaves approval to the teacher", async () => {
  const submissions: unknown[] = [];
  const support = {
    title: "Main idea",
    notes: ["A useful teaching point"],
    focus: [],
    formulas: [],
  };
  const clips = [
    {
      id: "new-clip",
      order: 1,
      text: "Saved narration",
      narrationHash: "hash",
      support: null,
      audioApproved: false,
      registered: true,
    },
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method !== "POST") return Response.json({ clips });
      const body = JSON.parse(String(options.body));
      submissions.push(body);
      if (body.action === "generate") return Response.json({ support, narrationHash: "hash" });
      return Response.json({ ok: true });
    }),
  );
  function Review() {
    const [requested, setRequested] = useState(["new-clip"]);
    const finish = () => setRequested([]);
    return (
      <Grade12SupportReview
        unit={5}
        skill="reading"
        requestedClips={requested}
        onRequestFinished={finish}
      />
    );
  }
  render(<Review />);
  await waitFor(() => expect(submissions).toEqual([{ action: "generate", clip: "new-clip" }]));
  const details = screen.getByText(/Review whiteboard support/).closest("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  expect(await screen.findByDisplayValue("Main idea")).toBeInTheDocument();
  expect(submissions).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Approve support notes" }));
  await screen.findByText("Support approved for this narration.");
  expect(submissions).toHaveLength(2);
});
