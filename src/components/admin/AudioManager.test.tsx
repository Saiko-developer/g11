import { act, render, screen, fireEvent, waitFor, cleanup, within } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { AudioManager } from "./AudioManager";
const data = {
  clips: [
    {
      id: "pilot",
      grade: 11,
      unit: 1,
      lesson_id: "g11-u1-grammar-walkthrough",
      section: "grammar",
      source: "walkthrough",
      segment_order: 1,
      script_version: "unchanged-v1",
      script: "Original fixed teaching narration",
      pilot: true,
      legacyReady: true,
      approved_version: null,
      versions: [],
      jobs: [],
    },
  ],
  requiredInRepository: 1,
  stats: { ttsSuccess: 0, ttsFailed: 0, estimatedCostUsd: null },
  control: { blocked_until: null },
  archiveParts: { 10: 0, 11: 0 },
  unitArchiveParts: { "11-1": 0 },
};
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
describe("Audio Manager UI", () => {
  it("shows actual returned counts and exact script without starting generation", async () => {
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(data));
    render(<AudioManager />);
    fireEvent.click(await screen.findByRole("button", { name: "All (1)" }));
    await screen.findByText("g11-u1-grammar-walkthrough · 1");
    expect(screen.getByText("Original fixed teaching narration")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("max")).toBe("1");
    expect(fetcher.mock.calls.every(([, init]) => !init?.method)).toBe(true);
  });
  it("queues only explicitly confirmed pilot clips", async () => {
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_url, init) =>
        Response.json(init?.method === "POST" ? { ok: true, action: "enqueue" } : data),
      );
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<AudioManager />);
    fireEvent.click(await screen.findByRole("button", { name: "All (1)" }));
    await screen.findByText("g11-u1-grammar-walkthrough · 1");
    fireEvent.click(screen.getByRole("button", { name: "Prepare missing audio" }));
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Prepare missing audio" }));
    await waitFor(() =>
      expect(fetcher.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true),
    );
    const call = fetcher.mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(call![1]!.body as string)).toEqual({
      action: "enqueue",
      ids: ["pilot"],
      confirmed: true,
    });
    expect(fetcher.mock.calls.some(([url]) => String(url).includes("/api/tts"))).toBe(false);
  });
});

it("keeps shuffled scripts in numeric order across Review and All pages", async () => {
  const order = [12, 2, 10, 6, 8, 3, 1, 11, 5, 9, 7, 4];
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      ...data,
      clips: order.map((number) => ({
        ...data.clips[0],
        id: `clip-${number}`,
        segment_order: number,
        versions: [{ id: `version-${number}`, status: "pending" }],
      })),
    }),
  );
  render(<AudioManager />);
  const displayed = () =>
    screen
      .queryAllByText(/^g11-u1-grammar-walkthrough · \d+$/)
      .map((row) => Number(row.textContent?.split(" · ")[1]));
  await screen.findByText("g11-u1-grammar-walkthrough · 1");
  expect(displayed()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  fireEvent.click(screen.getByRole("button", { name: "Next page" }));
  expect(displayed()).toEqual([11, 12]);
  fireEvent.click(screen.getByRole("button", { name: "All (12)" }));
  expect(displayed()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

it("queues local work with the provider selector and leaves the Gemini processor separate", async () => {
  const fetcher = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (_url, init) =>
      Response.json(init?.method === "POST" ? { ok: true } : { ...data, localEnabled: true }),
    );
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<AudioManager />);
  fireEvent.change(await screen.findByLabelText("Voice provider"), {
    target: { value: "voxcpm2" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Prepare missing audio" }));
  await waitFor(() => {
    const post = fetcher.mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(post?.[1]?.body as string)).toMatchObject({
      action: "enqueue",
      engine: "voxcpm2",
      ids: ["pilot"],
    });
  });
});

it.each([10, 12])("edits, regenerates and deletes a Grade %i audio version", async (grade) => {
  const version = {
    id: "version-one",
    status: "approved",
    storage_path: "audio.mp3",
    script_text: "Updated teaching script",
  };
  const clip = {
    ...data.clips[0],
    grade,
    lesson_id: `g${grade}-u1-grammar`,
    source: grade === 10 ? "classroom" : "grade12-grammar",
    editable: true,
    versions: [version],
    approved_version: version.id,
  };
  const fetcher = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (_url, init) =>
      Response.json(init?.method === "POST" ? { ok: true } : { ...data, clips: [clip] }),
    );
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<AudioManager />);
  fireEvent.change(screen.getByLabelText("Grade"), { target: { value: String(grade) } });
  fireEvent.click(await screen.findByRole("button", { name: "All (1)" }));
  fireEvent.click(screen.getByText("Script and details"));
  fireEvent.click(screen.getByRole("button", { name: "Edit script" }));
  const editor = screen.getByLabelText("Teaching narration draft");
  expect(editor).toHaveValue(version.script_text);
  fireEvent.change(editor, { target: { value: "Revised script" } });
  const posts = () =>
    fetcher.mock.calls
      .filter(([, init]) => init?.method === "POST")
      .map(([, init]) => JSON.parse(String(init?.body)));
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await waitFor(() =>
    expect(posts()[0]).toMatchObject({
      action: "save-script",
      ids: [clip.id],
      script: "Revised script",
    }),
  );
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Regenerate audio" })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Regenerate audio" }));
  await waitFor(() => expect(posts()[1]).toMatchObject({ action: "regenerate", ids: [clip.id] }));
  const remove = screen.getByRole("button", { name: "Delete approved audio" });
  await waitFor(() => expect(remove).toBeEnabled());
  confirm.mockReturnValue(false);
  fireEvent.click(remove);
  expect(posts()).toHaveLength(2);
  confirm.mockReturnValue(true);
  fireEvent.click(remove);
  await waitFor(() =>
    expect(posts()[2]).toMatchObject({ action: "delete-audio", ids: [version.id] }),
  );
});

it("explains why deletion is disabled when migration 0025 is missing", async () => {
  const approved = { id: "approved", status: "approved", storage_path: "approved.mp3" };
  const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      ...data,
      audioDeletionAvailable: false,
      clips: [{ ...data.clips[0], versions: [approved], approved_version: approved.id }],
    }),
  );
  render(<AudioManager />);
  fireEvent.click(await screen.findByRole("button", { name: "All (1)" }));
  expect(screen.getByText(/requires Audio Manager migration 0025/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Delete approved audio" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Preview MP3" })).toBeEnabled();
  expect(fetcher.mock.calls.every(([, init]) => !init?.method)).toBe(true);
});

it("targets the previewable version, with deletion retries in version history", async () => {
  const approved = { id: "approved", status: "approved", storage_path: "approved.mp3" };
  const detached = {
    id: "detached",
    status: "rejected",
    storage_path: "detached.mp3",
    audio_deleted_at: "2026-11-25T00:00:00Z",
  };
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) =>
    Response.json(
      init?.method === "POST"
        ? { ok: true }
        : {
            ...data,
            audioDeletionAvailable: true,
            clips: [
              { ...data.clips[0], versions: [detached, approved], approved_version: approved.id },
            ],
          },
    ),
  );
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<AudioManager />);
  fireEvent.click(await screen.findByRole("button", { name: "All (1)" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete approved audio" }));
  const posts = () =>
    fetcher.mock.calls
      .filter(([, init]) => init?.method === "POST")
      .map(([, init]) => JSON.parse(String(init?.body)));
  await waitFor(() => expect(posts()[0]?.ids).toEqual([approved.id]));
  fireEvent.click(screen.getByText("Version history / restore"));
  const retry = screen.getByRole("button", { name: "Retry audio deletion" });
  await waitFor(() => expect(retry).toBeEnabled());
  fireEvent.click(retry);
  await waitFor(() => expect(posts()[1]?.ids).toEqual([detached.id]));
});

it("moves queued clips, including queued retries, after confirmation", async () => {
  let moved = false;
  const clip = (n: number, engine: string, attempts: number) => ({
    ...data.clips[0],
    id: "clip-" + n,
    segment_order: n,
    versions: [{ id: "v" + n, status: "queued" }],
    jobs: [{ version_id: "v" + n, engine, attempts, state: "queued", allow_generation: true }],
  });
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    if (init?.method === "POST") {
      moved = true;
      return Response.json({ ok: true, message: "Moved 1 to VoxCPM2" });
    }
    return Response.json({
      ...data,
      localEnabled: true,
      clips: [
        clip(1, moved ? "voxcpm2" : "gemini", 0),
        clip(2, moved ? "voxcpm2" : "gemini", 1),
        { ...data.clips[0], id: "missing", segment_order: 3 },
      ],
    });
  });
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  render(<AudioManager />);
  await screen.findByText("0 VoxCPM2 queued · 2 Gemini queued");
  fireEvent.change(screen.getByLabelText("Voice provider"), { target: { value: "voxcpm2" } });
  fireEvent.click(screen.getByRole("button", { name: "Queue (2)" }));
  const row = screen.getByText("g11-u1-grammar-walkthrough · 1").closest("article")!;
  expect(screen.getByRole("button", { name: "Prepare missing audio" })).toBeEnabled();
  expect(within(row).getByRole("checkbox")).toBeDisabled();
  expect(within(row).getByText(/queued · Gemini/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Process Gemini Queue (2)" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Move 2 queued to VoxCPM2 Local" }));
  expect(fetcher.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByRole("button", { name: "Move 2 queued to VoxCPM2 Local" }));
  await screen.findByText("2 VoxCPM2 queued · 0 Gemini queued");
  expect(within(row).getByText(/queued · VoxCPM2 Local/)).toBeInTheDocument();
  const call = fetcher.mock.calls.find(([, init]) => init?.method === "POST")!;
  expect(JSON.parse(String(call[1]?.body))).toEqual({
    action: "move-queue",
    ids: ["clip-1", "clip-2"],
    confirmed: true,
    engine: "voxcpm2",
  });
});

it("starts only the explicitly selected Mac unit and can pause without clearing jobs", async () => {
  let scope: { grade: number; unit: number } | null = null;
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    if (init?.method === "POST") {
      scope = JSON.parse(String(init.body)).macQueueScope;
      return Response.json({ ok: true });
    }
    return Response.json({ ...data, localEnabled: true, macQueueScope: scope });
  });
  render(<AudioManager />);
  fireEvent.change(await screen.findByLabelText("Voice provider"), {
    target: { value: "voxcpm2" },
  });
  expect(screen.getByText("Mac queue paused")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "3" } });
  expect(fetcher.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Process this unit on Mac" }));
  await screen.findByText("Mac queue target · Grade 11 · Unit 3");
  fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "4" } });
  expect(screen.getByText("Mac queue target · Grade 11 · Unit 3")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Pause Mac queue" }));
  await screen.findByText("Mac queue paused");
  expect(
    fetcher.mock.calls
      .filter(([, init]) => init?.method === "POST")
      .map(([, init]) => JSON.parse(String(init?.body))),
  ).toEqual([
    {
      action: "set-mac-queue-scope",
      ids: [],
      confirmed: true,
      macQueueScope: { grade: 11, unit: 3 },
    },
    { action: "set-mac-queue-scope", ids: [], confirmed: true, macQueueScope: null },
  ]);
});

it("compares a selected MP3 with the saved clip script and requires confirmation before upload", async () => {
  const script = "ကဲ၊ Subject and Predicate ကို လေ့လာကြမယ်။";
  const objectUrl = vi.stubGlobal(
    "URL",
    Object.assign(URL, {
      createObjectURL: vi.fn(() => "blob:preview"),
      revokeObjectURL: vi.fn(),
    }),
  );
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    if (url === "/api/transcribe") return Response.json({ text: "ကဲ၊ Subject ကို လေ့လာကြမယ်။" });
    if (String(url).includes("mp3=import")) {
      return Response.json(
        init?.method === "POST" ? { versionId: "uploaded" } : { script, fingerprint: "expected" },
      );
    }
    return Response.json(data);
  });
  try {
    render(<AudioManager />);
    fireEvent.click(await screen.findByRole("button", { name: "All (1)" }));
    fireEvent.click(await screen.findByRole("button", { name: "Upload MP3" }));
    const file = new File(["demo"], "clip.mp3", { type: "audio/mpeg" });
    fireEvent.change(await screen.findByLabelText(/MP3 file/), { target: { files: [file] } });
    expect(screen.getByText(script)).toBeTruthy();
    const upload = screen.getByRole<HTMLButtonElement>("button", { name: "Upload for review" });
    expect(upload.disabled).toBe(true);
    const checkbox = screen.getByRole("checkbox", { name: /I listened and confirmed/ });
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole("button", { name: /Compare transcript/ }));
    await screen.findByText(/The transcript differs/);
    expect(upload.disabled).toBe(true);
    fireEvent.click(checkbox);
    fireEvent.click(upload);
    await screen.findByText("MP3 uploaded and ready for review");
    expect(fetcher).toHaveBeenCalledWith(
      "/api/audio-manager?mp3=import&clip=pilot",
      expect.objectContaining({
        method: "POST",
        body: file,
        headers: { "Content-Type": "audio/mpeg", "X-Audio-Script-Reviewed": "expected" },
      }),
    );
  } finally {
    objectUrl.unstubAllGlobals();
  }
});

it("combines multiple MP3s in the reviewed order and submits one pending version", async () => {
  const join = vi.fn(async () => new Blob(["joined"], { type: "audio/mpeg" }));
  vi.doMock("@/lib/permanent-audio/join-mp3.client", () => ({ joinMp3Parts: join }));
  class PreviewURL extends URL {
    static createObjectURL = vi.fn(() => "blob:preview");
    static revokeObjectURL = vi.fn();
  }
  vi.stubGlobal("URL", PreviewURL);
  let transcriptions = 0;
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    if (url === "/api/transcribe")
      return Response.json({ text: ++transcriptions === 1 ? "Part two" : "Part one" });
    if (String(url).includes("mp3=import")) {
      return Response.json(
        init?.method === "POST"
          ? { versionId: "uploaded" }
          : { script: "Part one, part two", fingerprint: "expected" },
      );
    }
    return Response.json(data);
  });
  try {
    render(<AudioManager />);
    fireEvent.click(await screen.findByRole("button", { name: "All (1)" }));
    fireEvent.click(await screen.findByRole("button", { name: "Upload MP3" }));
    const input = await screen.findByLabelText<HTMLInputElement>(/MP3 files/);
    expect(input.multiple).toBe(true);
    const first = new File(["one"], "clip-2.mp3", { type: "audio/mpeg" });
    const second = new File(["two"], "clip-10.mp3", { type: "audio/mpeg" });
    fireEvent.change(input, { target: { files: [second, first] } });
    const list = screen.getByRole("list", { name: "MP3 playback order" });
    expect(within(list).getAllByRole("listitem")[0].textContent).toContain("clip-2.mp3");
    const confirm = screen.getByRole("checkbox", { name: /I listened and confirmed/ });
    fireEvent.click(confirm);
    fireEvent.click(screen.getByRole("button", { name: "Move part 2 up" }));
    expect(confirm).not.toBeChecked();
    expect(within(list).getAllByRole("listitem")[0].textContent).toContain("clip-10.mp3");
    fireEvent.click(screen.getByRole("button", { name: /Compare transcript/ }));
    await screen.findByText("Part two Part one", { exact: false });
    expect(transcriptions).toBe(2);
    fireEvent.click(confirm);
    fireEvent.click(screen.getByRole("button", { name: "Upload for review" }));
    await screen.findByText("MP3 uploaded and ready for review");
    expect(join).toHaveBeenCalledWith([second, first]);
    const uploads = fetcher.mock.calls.filter(
      ([url, request]) => String(url).includes("mp3=import") && request?.method === "POST",
    );
    expect(uploads).toHaveLength(1);
    expect(uploads[0][1]).toMatchObject({
      body: await join.mock.results[0].value,
      headers: { "Content-Type": "audio/mpeg", "X-Audio-Script-Reviewed": "expected" },
    });
  } finally {
    vi.doUnmock("@/lib/permanent-audio/join-mp3.client");
    vi.unstubAllGlobals();
  }
});

it("selects VoxCPM2 Cloud, saves voice settings and processes only the cloud lesson queue", async () => {
  const clip = data.clips[0];
  const fixture = {
    ...data,
    localEnabled: true,
    voxCloudEnabled: true,
    clips: [{ ...clip, jobs: [{ version_id: "cloud", state: "queued", engine: "voxcpm2_cloud" }] }],
  };
  const fetcher = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (_url, init) =>
      Response.json(init?.method === "POST" ? { state: "pending" } : fixture),
    );
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<AudioManager />);
  const provider = await screen.findByLabelText("Voice provider");
  expect(screen.getByRole("option", { name: "VoxCPM2 Local" })).toBeTruthy();
  fireEvent.change(provider, { target: { value: "voxcpm2_cloud" } });
  fireEvent.click(screen.getByText("VoxCPM2 Cloud voice settings"));
  fireEvent.change(screen.getByLabelText("Voice instructions"), {
    target: { value: "Conversational teacher" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save voice settings" }));
  await screen.findByText("Settings saved for new VoxCPM2 Cloud jobs.");
  fireEvent.click(screen.getByRole("button", { name: "Process VoxCPM2 Cloud Queue (1)" }));
  await screen.findByText("Processed 1 of 1 queued clips");
  const actions = fetcher.mock.calls.flatMap(([, init]) =>
    init?.method === "POST" ? [JSON.parse(String(init.body))] : [],
  );
  expect(actions[0]).toMatchObject({
    action: "save-vox-cloud-profile",
    voxCloudProfile: { instruction: "Conversational teacher", speed: 1, pauseMs: 500 },
  });
  expect(actions[1]).toMatchObject({
    action: "process-selection",
    engine: "voxcpm2_cloud",
    ids: ["pilot"],
  });
});

it("updates the cloud progress ring from real job progress independently of the clip status tab", async () => {
  vi.useFakeTimers();
  const response = (runningProgress: number, finished = false) => ({
    ...data,
    voxCloudEnabled: true,
    clips: [
      { id: "done", status: "pending", state: "complete", progress: 100, engine: "voxcpm2_cloud" },
      {
        id: "current",
        status: finished ? "pending" : "generating",
        state: finished ? "complete" : "running",
        progress: runningProgress,
        engine: "voxcpm2_cloud",
      },
      { id: "waiting", status: "queued", state: "queued", progress: 0, engine: "voxcpm2_cloud" },
      { id: "other-provider", status: "queued", state: "queued", progress: 0, engine: "gemini" },
    ].map((job, index) => ({
      ...data.clips[0],
      id: job.id,
      segment_order: index + 1,
      versions: [{ id: job.id, status: job.status }],
      jobs: [{ version_id: job.id, state: job.state, progress: job.progress, engine: job.engine }],
    })),
  });
  const fetcher = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => Response.json(response(50)));
  try {
    render(<AudioManager />);
    await act(async () => {});
    fireEvent.change(screen.getByLabelText("Voice provider"), {
      target: { value: "voxcpm2_cloud" },
    });
    const panel = screen.getByRole("region", { name: "VoxCPM2 Cloud generation queue" });
    const ring = within(panel).getByRole("progressbar");
    expect(ring).toHaveAttribute("aria-valuenow", "50");
    expect(panel).toHaveTextContent("1 complete · 2 left");
    expect(panel).toHaveTextContent("Grade 11 · Unit 1 · Clip 2 · 50%");
    expect(panel.querySelector('[class*="motion-safe:animate-spin"]')).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Failed (0)" }));
    fetcher.mockImplementation(async () => Response.json(response(100, true)));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(ring).toHaveAttribute("aria-valuenow", "66");
    expect(panel).toHaveTextContent("2 complete · 1 left");
    expect(panel.querySelector('[class*="motion-safe:animate-spin"]')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it("reports an expired Cloud finalization as interrupted and queues recovery without new TTS", async () => {
  const version = { id: "cloud-v1", status: "generating", provider: "voxcpm2_cloud" };
  const clip = {
    ...data.clips[0],
    versions: [version],
    jobs: [
      {
        version_id: version.id,
        engine: "voxcpm2_cloud",
        state: "running",
        progress: 90,
        lease_until: "2020-01-01T00:00:00Z",
      },
    ],
  };
  const fetcher = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (_url, init) =>
      Response.json(
        init?.method === "POST" ? { ok: true } : { ...data, voxCloudEnabled: true, clips: [clip] },
      ),
    );
  render(<AudioManager />);
  fireEvent.change(await screen.findByLabelText("Voice provider"), {
    target: { value: "voxcpm2_cloud" },
  });
  const panel = screen.getByRole("region", { name: "VoxCPM2 Cloud generation queue" });
  expect(within(panel).getByText(/Needs attention/)).toBeVisible();
  expect(within(panel).queryByText(/1 running/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Failed (1)" })).toBeVisible();
  fireEvent.click(within(panel).getByRole("button", { name: "Recover saved audio" }));
  await waitFor(() =>
    expect(
      fetcher.mock.calls
        .filter(([, init]) => init?.method === "POST")
        .map(([, init]) => JSON.parse(String(init?.body))),
    ).toEqual([{ action: "resume", ids: [version.id], confirmed: true }]),
  );
  expect(await screen.findByText(/Saved-audio recovery queued/)).toBeVisible();
});

it("stops launching Cloud clips after the current batch request finishes", async () => {
  const clips = ["one", "two"].map((id, index) => ({
    ...data.clips[0],
    id,
    segment_order: index + 1,
    versions: [{ id, status: "queued", provider: "voxcpm2_cloud" }],
    jobs: [{ version_id: id, engine: "voxcpm2_cloud", state: "queued", progress: 0 }],
  }));
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const fetcher = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (_url, init) =>
      init?.method === "POST" ? pending : Response.json({ ...data, voxCloudEnabled: true, clips }),
    );
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<AudioManager />);
  fireEvent.change(await screen.findByLabelText("Voice provider"), {
    target: { value: "voxcpm2_cloud" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Process VoxCPM2 Cloud Queue (2)" }));
  fireEvent.click(screen.getByRole("button", { name: "Stop after current clip" }));
  expect(screen.getByText(/Stopping after current clip/)).toBeVisible();
  await act(async () => finish(Response.json({ state: "pending" })));
  expect(await screen.findByText("Batch stopped. Remaining clips are still queued.")).toBeVisible();
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
});

it("keeps a deleted approved recording visible and lets its clip be prepared again", async () => {
  const approved = {
    id: "approved-then-deleted",
    status: "approved",
    storage_path: "approved.mp3",
    script_text: "Saved teaching script",
  };
  const clip = {
    ...data.clips[0],
    grade: 10,
    unit: 2,
    lesson_id: "g10-u2-grammar",
    approved_version: approved.id,
    versions: [approved],
  };
  const other = {
    ...clip,
    id: "never-generated",
    segment_order: 2,
    approved_version: null,
    versions: [],
  };
  let deleted = false;
  const posts: { action: string; ids: string[] }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    if (init?.method === "POST") {
      const post = JSON.parse(String(init.body));
      posts.push(post);
      if (post.action === "delete-audio") deleted = true;
      return Response.json({ ok: true });
    }
    return Response.json({
      ...data,
      clips: [
        deleted
          ? {
              ...clip,
              approved_version: null,
              versions: [
                {
                  ...approved,
                  status: "rejected",
                  storage_path: null,
                  audio_deleted_at: "2026-12-02T00:00:00Z",
                },
              ],
            }
          : clip,
        other,
      ],
      unitArchiveParts: { "10-2": deleted ? 0 : 1 },
    });
  });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<AudioManager />);
  fireEvent.change(screen.getByLabelText("Grade"), { target: { value: "10" } });
  fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "2" } });
  fireEvent.click(await screen.findByRole("button", { name: "Approved (1)" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete approved audio" }));
  await waitFor(() => expect(screen.getByLabelText("Status")).toHaveValue("deleted"));
  expect(posts[0]).toMatchObject({ action: "delete-audio", ids: [approved.id] });
  expect(screen.getByRole("button", { name: "Approved (0)" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Download Unit 2 ZIP" })).toBeNull();
  expect(screen.getByText("Audio deleted", { exact: true })).toBeInTheDocument();
  fireEvent.click(screen.getByText("Version history / restore"));
  expect(screen.getByText(/2026.*Audio deleted|Audio deleted.*bytes/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Prepare missing audio" }));
  await waitFor(() => expect(posts[1]).toMatchObject({ action: "enqueue", ids: [clip.id] }));
});

it("offers separate actions for a published MP3 and a replacement awaiting review", async () => {
  const approved = { id: "published", status: "approved", storage_path: "published.mp3" };
  const replacement = { id: "replacement", status: "pending", storage_path: "replacement.mp3" };
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      ...data,
      clips: [
        {
          ...data.clips[0],
          versions: [replacement, approved],
          approved_version: approved.id,
        },
      ],
    }),
  );
  render(<AudioManager />);
  expect(await screen.findByRole("button", { name: "Approved (1)" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Delete approved audio" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Delete generated audio" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
});

it("hides removed narration from every view and shows it again after restoration", async () => {
  let removed = true;
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json({
      ...data,
      requiredInRepository: 2,
      clips: [
        ...data.clips,
        {
          ...data.clips[0],
          id: "retired",
          segment_order: 2,
          removed_from_lesson: removed,
          versions: [{ id: "retired-version", status: "pending" }],
        },
      ],
    }),
  );

  render(<AudioManager />);
  fireEvent.click(await screen.findByRole("button", { name: "All (1)" }));
  expect(screen.getByText("g11-u1-grammar-walkthrough · 1")).toBeVisible();
  expect(screen.queryByText("g11-u1-grammar-walkthrough · 2")).toBeNull();
  expect(screen.queryByRole("option", { name: "removed" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Restore to lesson" })).toBeNull();

  removed = false;
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  expect(await screen.findByRole("button", { name: "All (2)" })).toBeVisible();
  expect(screen.getByText("g11-u1-grammar-walkthrough · 2")).toBeVisible();
});

it("skips a failed Cloud clip and processes the next clip after a provider cooldown", async () => {
  const clips = ["one", "two"].map((id, index) => ({
    ...data.clips[0],
    id,
    segment_order: index + 1,
    versions: [{ id, status: "queued", provider: "voxcpm2_cloud" }],
    jobs: [{ version_id: id, engine: "voxcpm2_cloud", state: "queued" }],
  }));
  const process = vi.fn()
    .mockReturnValueOnce({ state: "failed", message: "VoxCPM2 is busy." })
    .mockReturnValueOnce({ state: "idle", retryInMs: 1 })
    .mockReturnValueOnce({ state: "pending" });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) =>
    Response.json(init?.method === "POST" ? process(JSON.parse(String(init.body))) : {
      ...data, clips, voxCloudEnabled: true,
    }),
  );
  render(<AudioManager />);
  fireEvent.change(await screen.findByLabelText("Voice provider"), {
    target: { value: "voxcpm2_cloud" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Process VoxCPM2 Cloud Queue (2)" }));

  expect(await screen.findByText("Processed 2 of 2 queued clips · 1 failed and skipped")).toBeVisible();
  expect(process).toHaveBeenCalledTimes(3);
  expect(process.mock.calls.every(([request]) =>
    request.action === "process-selection" && request.engine === "voxcpm2_cloud"
  )).toBe(true);
});

it("confirms deletion of all saved versions in an exact section and processes bounded batches", async () => {
  const ids = Array.from({ length: 9 }, (_, i) => `version-${i}`);
  const lesson = { grade: 11, unit: 1, section: "grammar" };
  const posts: unknown[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    if (init?.method !== "POST") return Response.json(data);
    const request = JSON.parse(String(init.body));
    posts.push(request);
    return Response.json(request.action === "list-section-audio-deletion"
      ? { ids }
      : { deleted: request.ids.length, failures: [] });
  });
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  render(<AudioManager />);
  const button = await screen.findByRole("button", { name: "Delete all generated audio in section" });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  await waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.stringContaining("9 saved audio versions in Grade 11, Unit 1, grammar")));
  expect(posts).toEqual([{ action: "list-section-audio-deletion", lesson }]);
  confirm.mockReturnValue(true);
  fireEvent.click(button);
  expect(await screen.findByText("Deleted 9 saved audio versions.")).toBeVisible();
  expect(posts.slice(2)).toEqual([
    { action: "delete-section-audio", lesson, ids: ids.slice(0, 8), confirmed: true },
    { action: "delete-section-audio", lesson, ids: ids.slice(8), confirmed: true },
  ]);
  fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "" } });
  expect(button).toBeDisabled();
});

it("removes only the selected Grade 12 Unit 8 section from the queue", async () => {
  const posts: unknown[] = [];
  const clips = ["reading", "writing"].map((section) => ({
    ...data.clips[0],
    id: section,
    lesson_id: "g12-u8-" + section + "-supplemental",
    grade: 12, unit: 8, section,
    versions: [{ id: section + "-version", status: "queued" }],
    jobs: [{ version_id: section + "-version", state: "queued", engine: "voxcpm2_cloud" }],
  }));
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    if (init?.method !== "POST") return Response.json({ ...data, clips });
    posts.push(JSON.parse(String(init.body)));
    return Response.json({ message: "Removed 1 queued job." });
  });
  render(<AudioManager />);
  fireEvent.change(screen.getByLabelText("Grade"), { target: { value: "12" } });
  fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "8" } });
  fireEvent.change(screen.getByLabelText("Section"), { target: { value: "reading" } });
  fireEvent.click(await screen.findByRole("button", { name: "Remove section from queue (1)" }));
  await screen.findByText("Removed 1 queued job.");
  expect(posts).toEqual([{
    action: "dequeue", ids: [], confirmed: true,
    lesson: { grade: 12, unit: 8, section: "reading" },
  }]);
});

it("handles a plain-text server failure while enqueuing a section in small batches", async () => {
  const lengths: number[] = [];
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const clips = Array.from({ length: 12 }, (_, i) => ({
    ...data.clips[0], id: "clip-" + i, segment_order: i + 1,
  }));
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    if (init?.method !== "POST") return Response.json({ ...data, clips });
    lengths.push(JSON.parse(String(init.body)).ids.length);
    return lengths.length === 1 ? Response.json({ ok: true }) :
      new Response("Internal server error", { status: 500 });
  });
  render(<AudioManager />);
  fireEvent.click(await screen.findByRole("button", { name: "Enqueue section (12)" }));
  await screen.findByText(/The server returned HTTP 500/);
  expect(lengths).toEqual([8, 4]);
  expect(screen.queryByText(/not valid JSON/)).toBeNull();
});

it("retries a temporary library gateway failure without replaying a mutation", async () => {
  const fetcher = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }))
    .mockResolvedValueOnce(Response.json(data));
  render(<AudioManager />);
  expect(await screen.findByRole("button", { name: "All (1)" })).toBeEnabled();
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls.every(([, init]) => !init?.method)).toBe(true);
});
