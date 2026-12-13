import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SavedExamPapers } from "./SavedExamPapers";

const m = vi.hoisted(() => ({
  read: vi.fn(),
  prepared: true,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    params,
    search,
    children,
    "aria-label": label,
  }: {
    params: { unit: string };
    search: Record<string, string>;
    children: React.ReactNode;
    "aria-label"?: string;
  }) => (
    <a aria-label={label} href={`/mock-exam/${params.unit}?${new URLSearchParams(search)}`}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/AuthGate", () => ({
  useAuth: () => ({ account: { id: "student" }, sync: { prepared: m.prepared, state: "syncing" } }),
}));
vi.mock("@/lib/use-learning", () => ({ useLearningRecords: m.read }));
const empty = { records: [], ready: true, error: false };
beforeEach(() => {
  m.read.mockReset().mockReturnValue(empty);
  m.prepared = true;
});
afterEach(cleanup);

function record(id: string, title: string, grade?: number, configKey?: string) {
  return {
    id,
    data: {
      id,
      unit: 2,
      created_at: "2025-04-05T00:00:00Z",
      paper: { title, grade, configKey, sections: [] },
    },
  };
}

it("opens the original synchronized paper with its saved configuration", async () => {
  const id = "aaaaaaaa-0000-4000-8000-000000000000";
  m.read.mockReturnValue({
    ...empty,
    records: [record(id, "Earlier exam", undefined, "g12-v2|2,3|I,II|5")],
  });
  render(<SavedExamPapers userId="student" />);
  expect(m.read).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "My Exam Papers" }));
  const link = await screen.findByRole("link", { name: "Open paper: Earlier exam" });
  const url = new URL(link.getAttribute("href")!, "https://example.test");
  expect(url.pathname).toBe("/mock-exam/2");
  expect(url.searchParams.get("paperId")).toBe(id);
  expect(url.searchParams.get("grade")).toBe("12");
  expect(url.searchParams.get("units")).toBe("2,3");
  expect(url.searchParams.get("sections")).toBe("I,II");
  expect(url.searchParams.get("count")).toBe("5");
  expect(m.read).toHaveBeenCalledWith("student", "paper");
});

it.each([10, 11, 12] as const)("scopes the collapsed library to Grade %i", async (grade) => {
  render(<SavedExamPapers userId="student" grade={grade} />);
  const toggle = screen.getByRole("button", { name: /My Exam Papers/ });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(m.read).not.toHaveBeenCalled();
  fireEvent.click(toggle);
  expect(await screen.findByText(`No saved Grade ${grade} papers yet.`)).toBeVisible();
  expect(screen.queryByRole("combobox", { name: "Filter by grade" })).toBeNull();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("searchbox")).toBeNull();
});

it("filters the whole local library before paginating, with literal search characters", async () => {
  m.read.mockReturnValue({
    ...empty,
    records: [
      ...Array.from({ length: 15 }, (_, index) =>
        record("paper" + index, "Another exam " + index, 12),
      ),
      record("target", "Grammar 100%_", 12),
      record("different", "Grammar 100%_ Grade 11", 11),
    ],
  });
  render(<SavedExamPapers userId="student" />);
  fireEvent.click(screen.getByRole("button", { name: "My Exam Papers" }));
  fireEvent.change(screen.getByRole("combobox", { name: "Filter by grade" }), {
    target: { value: "12" },
  });
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: " Grammar 100%_ " } });
  expect(await screen.findByRole("link", { name: "Open paper: Grammar 100%_" })).toBeVisible();
  await waitFor(() => expect(screen.getAllByRole("link")).toHaveLength(1));
});

it("distinguishes incomplete synchronization from an empty library", () => {
  m.prepared = false;
  render(<SavedExamPapers userId="student" />);
  fireEvent.click(screen.getByRole("button", { name: "My Exam Papers" }));
  expect(screen.getByText("Preparing saved papers…")).toBeVisible();
  expect(screen.queryByText(/will appear here/)).toBeNull();
});
