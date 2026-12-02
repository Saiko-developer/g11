import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { GrammarScriptView } from "./GrammarScriptView";
import { UNIT1_GRAMMAR } from "@/data/grammar/unit1";
import { grammarSpeechNote } from "@/lib/grammarSpeechNote";

it("highlights the Grade 10 note only as its existing audio chunk starts", async () => {
  const players: TestAudio[] = [];
  class TestAudio {
    paused = true;
    onended: (() => void) | null = null;
    start: (() => void) | undefined;
    constructor() {
      players.push(this);
    }
    play() {
      return new Promise<void>((resolve) => {
        this.start = () => {
          this.paused = false;
          resolve();
        };
      });
    }
    pause() {
      this.paused = true;
    }
    end() {
      this.paused = true;
      this.onended?.();
    }
  }
  vi.stubGlobal("Audio", TestAudio);
  const create = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;
  URL.createObjectURL = vi.fn(() => "blob:voice");
  URL.revokeObjectURL = vi.fn();
  const fetchAudio = vi.fn(async (_url: string, _init: RequestInit) => new Response("voice"));
  vi.stubGlobal("fetch", fetchAudio);
  try {
    const original = UNIT1_GRAMMAR.sections[0];
    const scriptMy =
      "ပထမပိုင်းမှာ ဆရာနဲ့အတူ ဥပမာကို လေ့လာပါ။ ".repeat(22) +
      "ဒုတိယပိုင်းကို နားထောင်ပါ။ ".repeat(35);
    render(
      <GrammarScriptView
        grammar={{
          ...UNIT1_GRAMMAR,
          sections: [{ ...original, oral: { ...original.oral, scriptMy } }],
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Oral Explanation" }));
    await vi.waitFor(() => expect(players[0]?.start).toBeDefined());
    expect(screen.queryByRole("region", { name: "Current grammar clip note" })).toBeNull();
    await act(async () => players[0].start?.());
    const card = screen.getByRole("region", { name: "Current grammar clip note" });
    const requestText = (i: number) => JSON.parse(String(fetchAudio.mock.calls[i][1].body)).text;
    expect(within(card).getByText(grammarSpeechNote(requestText(0)))).toHaveAttribute(
      "aria-current",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Pause explanation" }));
    expect(card.querySelector("[aria-current]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Play explanation" }));
    await act(async () => players[0].start?.());
    await act(async () => players[0].end());
    expect(card.querySelector("[aria-current]")).toBeNull();
    await act(async () => players[1].start?.());
    expect(within(card).getByText(grammarSpeechNote(requestText(1)))).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(within(card).getByText(/^2 \/ /)).toBeInTheDocument();
  } finally {
    cleanup();
    vi.unstubAllGlobals();
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
  }
});
