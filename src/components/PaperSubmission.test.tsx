import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PaperSubmission } from "./PaperSubmission";
import type { MockExamPaper } from "@/lib/mockExam";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  upsert: vi.fn(),
  upload: vi.fn(),
  selectFilter: vi.fn(),
}));
vi.mock("./RequireSignIn", () => ({
  RequireSignIn: ({ children }: { children: unknown }) => children,
}));
vi.mock("./PhotoGallery", () => ({ PhotoGallery: () => null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: "student" }, access_token: "token" } },
      }),
    },
    storage: { from: () => ({ upload: mocks.upload }) },
    from: () => {
      const query = {
        select: () => query,
        eq: (...args: unknown[]) => {
          mocks.selectFilter(...args);
          return query;
        },
        order: () => query,
        range: () => query,
        abortSignal: mocks.read,
        upsert: mocks.upsert,
      };
      return query;
    },
  },
}));

const paper: MockExamPaper = {
  title: "My test paper",
  unit: 2,
  unitTopics: "",
  totalMarks: 10,
  durationMinutes: 20,
  sections: [],
};
const paperId = "aaaaaaaa-0000-4000-8000-000000000000";
const gradingButton = () => screen.getByRole("button", { name: "ဆရာအိုင့်ကို စစ်ခိုင်းမယ်" });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.read.mockResolvedValue({ data: [], error: null });
  mocks.upload.mockResolvedValue({ error: null });
  mocks.upsert.mockResolvedValue({ error: null });
  class MockImage {
    width = 2;
    height = 2;
    onload: (() => void) | null = null;
    set src(_url: string) {
      queueMicrotask(() => this.onload?.());
    }
  }
  vi.stubGlobal("Image", MockImage);
  const TestURL = class extends URL {
    static createObjectURL = () => "blob:test";
    static revokeObjectURL = () => {};
  };
  vi.stubGlobal("URL", TestURL);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
  } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,YQ==");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function addPhoto(name: string) {
  fireEvent.change(screen.getByLabelText(/Gallery/), {
    target: { files: [new File([name], name, { type: "image/jpeg" })] },
  });
  await screen.findByRole("img", { name: "Page 1" });
}

it("replaces the wrong photos before marking and saves another attempt against the same paper", async () => {
  const fetcher = vi.fn(async (url: string, _options?: RequestInit) =>
    url === "/api/grade-exam" ? Response.json({ score: 7, totalMarks: 10 }) : new Response("photo"),
  );
  vi.stubGlobal("fetch", fetcher);
  render(<PaperSubmission paper={paper} paperId={paperId} unit={2} userId="student" />);
  await addPhoto("wrong.jpg");
  fireEvent.click(screen.getByRole("button", { name: "Remove page 1" }));
  expect(gradingButton()).toBeDisabled();
  await addPhoto("first.jpg");
  fireEvent.click(gradingButton());
  fireEvent.click(await screen.findByRole("button", { name: "Submit another attempt" }));
  await addPhoto("second.jpg");
  fireEvent.click(gradingButton());
  await waitFor(() => expect(mocks.upsert).toHaveBeenCalledTimes(2));
  const [first, second] = mocks.upsert.mock.calls.map(([row]) => row);
  expect(first.id).not.toBe(second.id);
  expect(first.result.examPaperId).toBe(paperId);
  expect(second.result.examPaperId).toBe(paperId);
  expect(mocks.selectFilter).toHaveBeenCalledWith("result->>examPaperId", paperId);
  expect(fetcher.mock.calls.filter(([url]) => url === "/api/grade-exam")).toHaveLength(2);
  for (const [url, options] of fetcher.mock.calls) {
    if (url === "/api/grade-exam") {
      const body = JSON.parse(String(options?.body));
      expect(body.paperId).toBe(paperId);
      expect(body.paper).toBeUndefined();
    }
  }
});

it("keeps selected pages on a marking failure and retries saving a graded result without regrading", async () => {
  const grade = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ error: "Connection interrupted." }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ score: 8, totalMarks: 10 }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (url === "/api/grade-exam" ? grade() : new Response("photo"))),
  );
  mocks.upsert.mockResolvedValueOnce({ error: { message: "Network" } });
  mocks.upload
    .mockResolvedValueOnce({ error: null })
    .mockResolvedValueOnce({ error: { statusCode: "409" } });
  render(<PaperSubmission paper={paper} paperId={paperId} unit={2} userId="student" />);
  await addPhoto("answer.jpg");
  fireEvent.click(gradingButton());
  expect(await screen.findByRole("alert")).toHaveTextContent("Connection interrupted.");
  expect(screen.getByRole("img", { name: "Page 1" })).toBeVisible();
  fireEvent.click(gradingButton());
  fireEvent.click(await screen.findByRole("button", { name: "Retry saving attempt" }));
  await screen.findByRole("button", { name: "Submit another attempt" });
  expect(grade).toHaveBeenCalledTimes(2);
  expect(mocks.upsert.mock.calls[0][0].id).toBe(mocks.upsert.mock.calls[1][0].id);
});
