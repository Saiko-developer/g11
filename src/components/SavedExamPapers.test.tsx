import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SavedExamPapers } from "./SavedExamPapers";

const m = vi.hoisted(() => ({
  fetch: vi.fn(),
  eq: vi.fn(),
  or: vi.fn(),
  ilike: vi.fn(),
  range: vi.fn(),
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
  useAuth: () => ({ session: { user: { id: "student" } } }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const query = {
        select: () => query,
        eq: (...args: unknown[]) => {
          m.eq(...args);
          return query;
        },
        order: () => query,
        or: (...args: unknown[]) => {
          m.or(...args);
          return query;
        },
        ilike: (...args: unknown[]) => {
          m.ilike(...args);
          return query;
        },
        range: (...args: unknown[]) => {
          m.range(...args);
          return query;
        },
        abortSignal: m.fetch,
      };
      return query;
    },
  },
}));
beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

it("recovers the account's older original paper after the list request initially fails", async () => {
  const id = "aaaaaaaa-0000-4000-8000-000000000000";
  m.fetch.mockResolvedValueOnce({ error: { message: "Offline" } }).mockResolvedValueOnce({
    data: [
      {
        id,
        unit: 2,
        title: "Earlier exam",
        configKey: "g12-v2|2,3|I,II|5",
        grade: null,
        created_at: "2025-04-05T00:00:00Z",
      },
    ],
    error: null,
  });
  render(<SavedExamPapers userId="student" />);
  expect(m.fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "My Exam Papers" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  const href = (await screen.findByRole("link", { name: "Open paper: Earlier exam" })).getAttribute(
    "href",
  )!;
  const url = new URL(href, "https://example.test");
  expect(url.pathname).toBe("/mock-exam/2");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    paperId: id,
    units: "2,3",
    grade: "12",
    sections: "I,II",
    count: "5",
  });
  expect(m.eq).toHaveBeenCalledWith("user_id", "student");
});

it.each([10, 11, 12] as const)(
  "scopes a home list to Grade %i and hides it when collapsed",
  async (grade) => {
    m.fetch.mockResolvedValue({ data: [], error: null });
    render(<SavedExamPapers userId="student" grade={grade} />);
    const toggle = screen.getByRole("button", { name: /My Exam Papers/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(m.fetch).not.toHaveBeenCalled();
    fireEvent.click(toggle);
    expect(await screen.findByText(`No saved Grade ${grade} papers yet.`)).toBeVisible();
    expect(m.or).toHaveBeenCalledWith(
      `paper->>grade.eq.${grade},and(paper->>grade.is.null,paper->>configKey.like.g${grade}-v*)`,
    );
    expect(screen.queryByRole("combobox")).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("searchbox")).toBeNull();
  },
);

it("filters the account history before pagination and escapes title wildcard characters", async () => {
  m.fetch.mockResolvedValue({ data: [], error: null });
  render(<SavedExamPapers userId="student" />);
  fireEvent.click(screen.getByRole("button", { name: "My Exam Papers" }));
  fireEvent.change(screen.getByRole("combobox", { name: "Filter by grade" }), {
    target: { value: "12" },
  });
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: " Grammar 100%_ " } });
  expect(await screen.findByText("No papers match your search.")).toBeVisible();
  expect(m.eq).toHaveBeenLastCalledWith("user_id", "student");
  expect(m.or).toHaveBeenLastCalledWith(
    "paper->>grade.eq.12,and(paper->>grade.is.null,paper->>configKey.like.g12-v*)",
  );
  expect(m.ilike).toHaveBeenLastCalledWith("paper->>title", "%Grammar 100\\%\\_%");
  expect(m.range).toHaveBeenLastCalledWith(0, 10);
});
