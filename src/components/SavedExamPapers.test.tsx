import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SavedExamPapers } from "./SavedExamPapers";

const m = vi.hoisted(() => ({ fetch: vi.fn(), eq: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    params,
    search,
    children,
  }: {
    params: { unit: string };
    search: Record<string, string>;
    children: React.ReactNode;
  }) => <a href={`/mock-exam/${params.unit}?${new URLSearchParams(search)}`}>{children}</a>,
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
        range: () => query,
        abortSignal: m.fetch,
      };
      return query;
    },
  },
}));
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
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  const href = (await screen.findByRole("link", { name: "Open paper" })).getAttribute("href")!;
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
