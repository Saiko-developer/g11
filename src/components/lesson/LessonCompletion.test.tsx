import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { lessonSkills, LessonCompletionProvider, type Completion } from "@/lib/lessonCompletion";
import type { PracticeSkill } from "@/lib/practice";
import {
  LessonSection,
  SectionIcon,
  UnitCompletionRing,
  useSectionActivity,
  useSectionActivityCompletion,
} from "./LessonCompletion";

const mock = vi.hoisted(() => ({
  account: "student",
  records: new Map<string, Map<string, unknown>>(),
  listeners: new Set<() => void>(),
  rejectSave: false,
}));

vi.mock("@/components/AuthGate", () => ({
  useAuth: () => ({ account: { id: mock.account } }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("@/lib/offline-learning", () => ({
  subscribeLearning: (listener: () => void) => {
    mock.listeners.add(listener);
    return () => mock.listeners.delete(listener);
  },
  learningList: async (uid: string, kind: string) => [...mock.records.get(uid+":"+kind) ?? []]
    .map(([id, data]) => ({ id, data })),
  putLearning: async (uid: string, kind: string, id: string, data: unknown) => {
    if (mock.rejectSave) throw Error("Storage unavailable");
    const key = uid+":"+kind;
    const records = mock.records.get(key) ?? new Map();
    if (kind === "activity" && records.has(id) && (data as { value: unknown }).value === true) return;
    records.set(id, data);
    mock.records.set(key, records);
    mock.listeners.forEach((listener) => listener());
  },
}));
beforeEach(() => {
  localStorage.clear();
  mock.account = "student";
  mock.records.clear();
  mock.rejectSave = false;
});
afterEach(cleanup);

function Activity({ finished }: { finished: boolean }) {
  useSectionActivityCompletion(finished);
  return null;
}

function lesson(client: QueryClient, skill: PracticeSkill, finished = false) {
  return (
    <QueryClientProvider client={client}>
      <LessonCompletionProvider>
        <UnitCompletionRing grade={12} unit={4} />
        <LessonSection grade={12} unit={4} skill={skill} title="Emotional Well-Being">
          <Activity finished={finished} />
        </LessonSection>
      </LessonCompletionProvider>
    </QueryClientProvider>
  );
}

it("keeps the section card neutral, uses gold for all six and isolates the next account", async () => {
  const client = new QueryClient();
  const view = render(lesson(client, "reading"));
  for (const [index, skill] of lessonSkills.entries()) {
    view.rerender(lesson(client, skill));
    fireEvent.click(await screen.findByRole("button", { name: "Mark as complete" }));
    const done = await screen.findByRole("heading", {
      name: index === 5 ? "Unit complete" : new RegExp(`${skill} complete`, "i"),
    });
    expect(done.closest("section")).toHaveClass(index === 5 ? "bg-amber-50" : "bg-card");
  }
  expect(screen.getAllByRole("img", { name: "6 of 6 sections complete" })).toHaveLength(2);
  expect(screen.getByRole("link", { name: /continue to unit 5/i })).toBeVisible();

  mock.account = "teacher";
  view.rerender(lesson(client, "reading"));
  expect(await screen.findByRole("img", { name: "0 of 6 sections complete" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Unit complete" })).toBeNull();

  mock.account = "student";
  view.rerender(lesson(client, "reading"));
  const restored = await screen.findByRole("heading", { name: "Unit complete" });
  expect(restored.closest("section")).not.toHaveClass("lesson-completion-enter");
});

it("saves an automatic activity completion only once and offers retry after a failed write", async () => {
  const client = new QueryClient();
  mock.rejectSave = true;
  const view = render(lesson(client, "listening", true));
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t save your progress");
  expect(mock.records.size).toBe(0);
  mock.rejectSave = false;
  fireEvent.click(screen.getByRole("button", { name: "Retry saving completion" }));
  expect(await screen.findByRole("heading", { name: "Listening complete" })).toBeVisible();
  view.rerender(lesson(client, "listening", true));
  await waitFor(() => expect(mock.records.get("student:completion")?.size).toBe(1));
});

function ReadingActivity() {
  useSectionActivity(3, 6);
  return null;
}

it("draws a half border for counted activity and keeps that activity private to the account", async () => {
  const client = new QueryClient();
  const icon = () => <SectionIcon grade={11} unit={4} skill="reading" />;
  const wrap = (children: React.ReactNode) => (
    <QueryClientProvider client={client}>
      <LessonCompletionProvider>{children}</LessonCompletionProvider>
    </QueryClientProvider>
  );
  const { container, rerender } = render(
    wrap(
      <>
        {icon()}
        <LessonSection grade={11} unit={4} skill="reading" title="Unit 4">
          <ReadingActivity />
        </LessonSection>
      </>,
    ),
  );
  await waitFor(() =>
    expect(
      container.querySelectorAll("[data-section-stage=started] [data-filled=true]"),
    ).toHaveLength(5),
  );
  rerender(wrap(icon()));
  mock.account = "teacher";
  rerender(wrap(icon()));
  await waitFor(() =>
    expect(container.querySelector("[data-section-stage=unstarted]")).toBeInTheDocument(),
  );
  mock.account = "student";
  rerender(wrap(icon()));
  await waitFor(() =>
    expect(
      container.querySelectorAll("[data-section-stage=started] [data-filled=true]"),
    ).toHaveLength(5),
  );
  mock.records.set("student:completion", new Map([["11:4:reading", { grade: 11, unit: 4, skill: "reading" } satisfies Completion]]));
  mock.listeners.forEach((listener) => listener());
  await waitFor(() =>
    expect(container.querySelector("[data-section-stage=complete]")).toBeInTheDocument(),
  );
  expect(
    container.querySelectorAll("[data-section-stage=complete] [data-filled=true]"),
  ).toHaveLength(10);
  expect(container).not.toHaveTextContent(/%/);
});
