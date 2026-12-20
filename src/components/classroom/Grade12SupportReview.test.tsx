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

it("prefills the two current sentence fields and preserves both on approval", async () => {
  const currentSentence = {
    english: "Happiness means a state of well-being and contentment.",
    burmese: "ပျော်ရွှင်မှုဆိုတာ ကိုယ်စိတ်ချမ်းသာပြီး ရောင့်ရဲကျေနပ်နေတဲ့ အခြေအနေပါ။",
  };
  const preparedDraft = {
    title: "Happiness", notes: ["Definition"], focus: ["Happiness"], formulas: [], currentSentence,
  };
  const post = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (_url, init) => {
    if (init?.method === "POST") {
      post(JSON.parse(init.body));
      return Response.json({ ok: true });
    }
    return Response.json({ clips: [{
      id: "unit-2-clip", order: 7, text: "Narration", narrationHash: "hash",
      support: null, preparedDraft, audioApproved: false, registered: true,
    }] });
  }));
  render(<Grade12SupportReview unit={2} skill="reading" />);
  const panel = screen.getByText("Review whiteboard support").closest("details")!;
  panel.open = true;
  fireEvent(panel, new Event("toggle"));
  const clip = (await screen.findByText(/Clip 7 · Happiness/)).closest("details")!;
  clip.open = true;
  expect(screen.getByLabelText("Current sentence (English)")).toHaveValue(currentSentence.english);
  expect(screen.getByLabelText("Current sentence (Burmese)")).toHaveValue(currentSentence.burmese);
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Approve support notes" }));
  await waitFor(() => expect(post).toHaveBeenCalledWith(expect.objectContaining({
    support: expect.objectContaining({ currentSentence }),
  })));
});

it("shows separate whiteboard approval status and filters the current section", async () => {
  const support = { title: "Approved note", notes: ["Example"], focus: [], formulas: [] };
  const clips = [
    { id: "a", order: 1, text: "First", narrationHash: "a", support, audioApproved: false, registered: true },
    { id: "b", order: 2, text: "Second", narrationHash: "b", support: null, generatedDraft: { ...support, title: "Draft note" }, audioApproved: true, registered: true },
    { id: "c", order: 3, text: "Third", narrationHash: "c", support: null, audioApproved: true, registered: true },
  ];
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ clips })));
  render(<Grade12SupportReview unit={4} skill="reading" />);
  const panel = screen.getByText("Review whiteboard support").closest("details")!;
  panel.open = true;
  fireEvent(panel, new Event("toggle"));
  expect(await screen.findByText("1 / 3 approved")).toBeInTheDocument();
  expect(screen.getByText("Whiteboard approved")).toBeInTheDocument();
  expect(screen.getByText("Whiteboard draft ready")).toBeInTheDocument();
  expect(screen.getByText("Whiteboard missing")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Approved (1)" }));
  expect(screen.getByText("Whiteboard approved")).toBeInTheDocument();
  expect(screen.queryByText("Whiteboard missing")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Draft ready (1)" }));
  expect(screen.getByText("Whiteboard draft ready")).toBeInTheDocument();
  expect(screen.queryByText("Whiteboard approved")).not.toBeInTheDocument();
});

it("previews upgraded approved boards and prepares exact stages without saving or invoking AI", async () => {
  const posts: unknown[] = [];
  const support = {title:"Approved title",notes:["Existing approved note"],focus:[],formulas:[]};
  const text = "First exact teaching point.\nSecond exact teaching point.";
  vi.stubGlobal("fetch", vi.fn(async (_url:string, options?:RequestInit) => {
    if(options?.method === "POST") { posts.push(JSON.parse(String(options.body))); return Response.json({ok:true}); }
    return Response.json({clips:[{id:"approved",order:1,text,narrationHash:"saved-hash",support,audioApproved:true,registered:true}]});
  }));
  render(<Grade12SupportReview unit={4} skill="reading"/>);
  const review = screen.getByText("Review whiteboard support").closest("details")!;
  review.open = true;
  fireEvent(review,new Event("toggle"));
  const clip = (await screen.findByText(/Clip 1.*Approved title/)).closest("details")!;
  clip.open = true;
  fireEvent(clip,new Event("toggle"));
  expect(screen.getByText("Preview upgraded approved whiteboard")).toBeVisible();
  fireEvent.click(screen.getByRole("button",{name:"Prepare exact-script stages (no AI)"}));
  expect(posts).toHaveLength(0);
  const stages = JSON.parse((screen.getByLabelText("Progressive stage JSON") as HTMLTextAreaElement).value);
  expect(stages.map((stage:{anchor:string})=>stage.anchor)).toEqual(text.split("\n"));
  expect(screen.getByText("Whiteboard approved")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Approve support notes"}));
  await waitFor(()=>expect(posts).toHaveLength(1));
  expect(posts[0]).toMatchObject({clip:"approved",narrationHash:"saved-hash",support:{...support,progressiveStages:stages}});
});

it("mounts one Director independently of the legacy review and nested details",async()=>{
  const clips=[{id:"split-6",order:6,text:"Saved narration",narrationHash:"hash",audioApproved:true,registered:true,support:null}];
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({clips})));
  render(<Grade12SupportReview unit={1} skill="reading"/>);
  const director=screen.getByText("Intelligent Lesson Director").closest("details")!;
  director.open=true;fireEvent(director,new Event("toggle"));
  await screen.findByRole("region",{name:"Intelligent Lesson Director"});
  const legacy=screen.getByText("Review whiteboard support").closest("details")!;
  legacy.open=true;fireEvent(legacy,new Event("toggle"));
  await screen.findByText(/Clip 6.*Support needed/);
  expect(screen.getAllByRole("region",{name:"Intelligent Lesson Director"})).toHaveLength(1);
  legacy.open=false;fireEvent(legacy,new Event("toggle"));
  expect(screen.getAllByRole("region",{name:"Intelligent Lesson Director"})).toHaveLength(1);
});
