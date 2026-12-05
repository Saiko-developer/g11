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

it("offers manual Gemini whiteboard drafts only in the split Unit 1 Reading view", async () => {
  const support = {
    title: "Manner and manners",
    notes: ["Burmese review notes"],
    focus: [],
    formulas: [],
  };
  const posts: unknown[] = [];
  const clip = {
    id: "split-2",
    order: 2,
    text: "Exact saved explanation",
    narrationHash: "hash",
    support: null,
    audioApproved: false,
    registered: true,
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options?: RequestInit) => {
      const split = url.includes("layout=split");
      if (options?.method === "POST") {
        expect(split).toBe(true);
        posts.push(JSON.parse(String(options.body)));
        return Response.json({ support, narrationHash: "hash" });
      }
      return Response.json({ clips: [{ ...clip, id: split ? clip.id : "original-2" }] });
    }),
  );
  render(<Grade12SupportReview unit={1} skill="reading" requestedClips={[clip.id]} />);
  const details = screen.getByText("Review whiteboard support").closest("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  fireEvent.click(screen.getByRole("button", { name: "View original clip timings" }));
  await screen.findByText(/Clip 2.*Support needed/);
  expect(
    screen.queryByRole("button", { name: "Generate whiteboard draft", hidden: true }),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Review split clips" }));
  const clipDetails = (await screen.findByText(/Clip 2.*Support needed/)).closest("details")!;
  clipDetails.open = true;
  fireEvent(clipDetails, new Event("toggle"));
  expect(posts).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Generate whiteboard draft" }));
  expect(await screen.findByDisplayValue(support.title)).toBeVisible();
  expect(screen.getByDisplayValue(support.notes[0])).toBeInTheDocument();
  expect(posts).toEqual([{ action: "generate", clip: clip.id }]);
});

it("prefills a prepared draft and requires manual approval to save it", async () => {
  const preparedDraft = {
    title: "Exercise A",
    notes: ["Match meaning and part of speech"],
    focus: [],
    formulas: [],
  };
  const posts: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        posts.push(JSON.parse(String(options.body)));
        return Response.json({ ok: true });
      }
      return Response.json({
        clips: url.includes("layout=split")
          ? [
              {
                id: "split-22",
                order: 22,
                text: "Saved exercise narration",
                narrationHash: "hash",
                support: null,
                preparedDraft,
                registered: true,
                audioApproved: false,
              },
            ]
          : [],
      });
    }),
  );
  render(<Grade12SupportReview unit={1} skill="reading" />);
  const details = screen.getByText("Review whiteboard support").closest("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  const row = (await screen.findByText(/Clip 22.*Exercise A/)).closest("details")!;
  row.open = true;
  fireEvent(row, new Event("toggle"));
  expect(screen.getByText("Prepared draft ready for review.")).toBeVisible();
  expect(screen.getByDisplayValue(preparedDraft.notes[0])).toBeVisible();
  expect(posts).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Approve support notes" }));
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0]).toMatchObject({
    clip: "split-22",
    narrationHash: "hash",
    support: preparedDraft,
  });
});
