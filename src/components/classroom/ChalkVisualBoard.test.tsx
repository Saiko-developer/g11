import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ChalkVisualBoard } from "./ChalkVisualBoard";
import type { VisualScene } from "@/lib/classroom/chalk-scene";
import { classroomScreenText } from "./useClassroomVoice";

const scene: VisualScene = {
  title: "Apposition",
  alreadyTimed: false,
  items: [
    { id: "one", kind: "formula", parts: ["My son", "↔", "a musician"], anchors: ["My son"] },
    { id: "two", kind: "note", text: "Later teaching point", anchors: ["Later teaching point"] },
  ],
};
it("renders visual relationships, rewinds with the audio, and sends only selected visible text to the voice bridge", () => {
  const ask = vi.fn(),
    classic = vi.fn();
  const board = (elapsed: number) => (
    <div data-saya-classroom-board>
      <ChalkVisualBoard
        scene={scene}
        transcript="My son. Later teaching point"
        elapsed={elapsed}
        duration={20}
        manual={false}
        onAsk={ask}
        onClassic={classic}
      />
    </div>
  );
  const { rerender, container } = render(board(0));
  expect(screen.getByRole("region", { name: "Rule structure" })).toBeTruthy();
  expect(screen.queryByText("Later teaching point")).not.toBeInTheDocument();
  expect(classroomScreenText(container)).toContain("My son");
  expect(classroomScreenText(container)).not.toContain("Later teaching point");
  expect(classroomScreenText(container)).not.toContain("Classic board");
  fireEvent.click(screen.getByRole("button", { name: "Ask Saya Owl about a musician" }));
  expect(ask).toHaveBeenCalledWith("a musician");
  rerender(board(20));
  expect(screen.getByText("Later teaching point")).toBeVisible();
  rerender(board(0));
  expect(screen.queryByText("Later teaching point")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Show all points" }));
  expect(screen.getByText("Later teaching point")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Follow audio" }));
  expect(screen.queryByText("Later teaching point")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Classic board" }));
  expect(classic).toHaveBeenCalledOnce();
});
