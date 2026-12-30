import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Route, SectionCard } from "./mock-exam.$unit";

const id = "aaaaaaaa-0000-4000-8000-000000000000";
const route = vi.hoisted(() => ({ search: {} as Record<string, unknown>, navigate: vi.fn(), cache: undefined as unknown }));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  createFileRoute: () => (config: object) => ({
    ...config,
    useParams: () => ({ unit: "2" }),
    useSearch: () => route.search,
  }),
  useNavigate: () => route.navigate,
  useRouterState: () => "",
}));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: undefined }) }));
vi.mock("@/lib/use-learning", () => ({ useLearningRecords: () => ({ records: [] }) }));
vi.mock("@/components/SiteHeader", () => ({ SiteHeader: () => null }));
vi.mock("@/components/StudentDetailWorkspace", () => ({
  StudentDetailWorkspace: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/AuthGate", () => ({
  useAuth: () => ({
    ready: true,
    session: { access_token: "token", user: { id: "student" } },
    account: { id: "student" }, sync: { prepared: true },
  }),
}));
vi.mock("@/components/AnswerKeyDialog", () => ({ AnswerKeyDialog: () => null }));
vi.mock("@/components/PaperSubmission", () => ({
  PaperSubmission: ({ paperId }: { paperId: string }) => <p>Answer upload for {paperId}</p>,
}));
vi.mock("@/lib/offline-learning", () => ({
  getLearning: async () => route.cache,
  putLearning: async (_uid: string, _kind: string, _id: string, data: unknown) => { route.cache = data; },
}));
vi.mock("@/lib/learning-sync", () => ({ cloudLearningSaved: vi.fn() }));

afterEach(() => {
  cleanup();
  route.cache = undefined;
  vi.unstubAllGlobals();
});

it("retries a disconnected saved-paper link, then reopens the exact paper again after refresh", async () => {
  route.search = { paperId: id, units: "2", grade: 12 };
  const payload = () =>
    Response.json({
      paperId: id,
      createdAt: "2025-03-10T09:00:00Z",
      paper: {
        title: "Original exam paper",
        sections: [],
        durationMinutes: 30,
        units: [2],
        grade: 12,
      },
    });
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(Error("Offline"))
    .mockImplementation(async () => payload());
  vi.stubGlobal("fetch", fetcher);
  const Page = (Route as unknown as { component: () => React.JSX.Element }).component;
  const first = render(<Page />);
  expect(await screen.findByText("Could not reopen the paper.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Original exam paper")).toBeInTheDocument();
  expect(await screen.findByText(`Answer upload for ${id}`)).toBeInTheDocument();
  first.unmount();
  render(<Page />);
  await screen.findByText(`Answer upload for ${id}`);
  expect(fetcher).toHaveBeenCalledTimes(2);
  for (const [url, options] of fetcher.mock.calls)
    expect([url, options.method]).toEqual([`/api/mock-exam?paperId=${id}`, "GET"]);
});

it("displays only the topic label on reopened Section III questions", () => {
  render(
    <SectionCard
      showAnswers={false}
      section={{
        id: "III",
        title: "Sentence Transformation",
        marks: 1,
        type: "transformation",
        instructions: "Use the exact word in the hint.",
        items: [
          {
            number: 1,
            sentence: "1. I have a friend. Her father is a doctor. [whose]",
            instruction: "Join using whose",
            answer: "I have a friend whose father is a doctor.",
          },
        ],
      }}
    />,
  );
  expect(screen.getByText("[Relative clauses]")).toBeInTheDocument();
  expect(screen.queryByText(/whose|1\. 1\./)).toBeNull();
});
