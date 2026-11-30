import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import transcripts from "@/data/grade12/listeningCaptions.json";
import { Unit1ListeningSpeaking } from "./Unit1ListeningSpeaking";
import { Grade12ListeningAudio, Grade12SpeakingFollowAlong } from "./ListeningAudio";

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each(Array.from({ length: 12 }, (_, index) => index + 1))(
  "binds Unit %i bilingual captions to the original recording",
  (unit) => {
    const { audioSha256, cues } = transcripts[String(unit) as keyof typeof transcripts];
    const audio = readFileSync(`public/audio/grade12/unit${unit}.mp3`);
    expect(createHash("sha256").update(audio).digest("hex")).toBe(audioSha256);
    expect(cues.length).toBeGreaterThan(10);

    for (const [index, cue] of cues.entries()) {
      expect(cue.start).toBeGreaterThanOrEqual(index ? cues[index - 1].end : 0);
      expect(cue.end).toBeGreaterThan(cue.start);
      expect(cue.my).toMatch(/[က-အ]/);
      expect(cue.words.map((word) => word.word).join("")).toBe(cue.en);
      expect(
        cue.words.every(({ start, end }) => start >= cue.start && start <= end && end <= cue.end),
      ).toBe(true);
    }

    render(<Grade12ListeningAudio unit={unit} />);
    expect(screen.getByLabelText(`Unit ${unit} listening track`)).toHaveAttribute(
      "src",
      `/audio/grade12/unit${unit}.mp3?v=${audioSha256.slice(0, 12)}`,
    );
  },
);

it("seeks the recording and independently toggles the live subtitle languages", () => {
  render(<Grade12ListeningAudio unit={12} />);
  const audio = screen.getByLabelText("Unit 12 listening track") as HTMLAudioElement;
  fireEvent.loadedMetadata(audio);
  const cue = transcripts["12"].cues[5];
  audio.currentTime = cue.start;
  fireEvent.seeked(audio);

  let subtitle = screen.getByRole("region", { name: "Live audio subtitles" });
  expect(subtitle.querySelector('[lang="en"]')).toHaveTextContent(cue.en);
  expect(subtitle.querySelector('[lang="my"]')).toHaveTextContent(cue.my);
  fireEvent.click(screen.getByRole("button", { name: "English" }));
  expect(subtitle.querySelector('[lang="en"]')).toBeNull();
  expect(subtitle.querySelector('[lang="my"]')).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "မြန်မာ" }));
  expect(screen.queryByRole("region", { name: "Live audio subtitles" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "English" }));
  subtitle = screen.getByRole("region", { name: "Live audio subtitles" });
  expect(subtitle.querySelector('[lang="en"]')).toBeVisible();
});

it.each([false, true])(
  "plays through transcript boundaries (speaking reference: %s)",
  (reference) => {
    render(<Grade12ListeningAudio unit={12} reference={reference} />);
    const audio = screen.getByLabelText("Unit 12 listening track") as HTMLAudioElement;
    fireEvent.loadedMetadata(audio);
    const cue = transcripts["12"].cues[5];
    const next = transcripts["12"].cues[6];

    const transcript = screen.getByText(/စာတန်းအပြည့်/).closest("details")!;
    transcript.open = true;
    fireEvent.click(within(transcript).getByText(cue.en).closest("button")!);
    expect(audio.currentTime).toBe(cue.start);
    expect(audio.play).toHaveBeenCalledOnce();

    audio.currentTime = next.start;
    fireEvent.timeUpdate(audio);
    expect(audio.pause).not.toHaveBeenCalled();
    expect(
      screen.getByRole("region", { name: "Live audio subtitles" }).querySelector('[lang="en"]'),
    ).toHaveTextContent(next.en);
  },
);

it("keeps textbook practice available and plays the selected Grade 12 recorded sentence", () => {
  render(
    <Grade12SpeakingFollowAlong
      unit={2}
      textbookLines={[
        {
          id: "practice",
          page: 19,
          en: "When do you feel happiest?",
          my: "ဘယ်အချိန်မှာ အပျော်ဆုံးလဲ။",
        },
      ]}
    />,
  );
  const practice = screen.getByRole("region", { name: "Grade 12 shadowing practice" });
  expect(within(practice).getByText("Textbook page 19")).toBeVisible();

  fireEvent.click(
    within(screen.getByRole("navigation", { name: "Shadowing source" })).getByRole("button", {
      name: /မူရင်းအသံ/,
    }),
  );
  const audio = screen.getByLabelText("Unit 2 original shadowing audio") as HTMLAudioElement;
  expect(audio).toHaveAttribute(
    "src",
    `/audio/grade12/unit2.mp3?v=${transcripts["2"].audioSha256.slice(0, 12)}`,
  );
  fireEvent.loadedMetadata(audio);
  const cue = transcripts["2"].cues[3];
  fireEvent.click(screen.getByRole("button", { name: (name) => name === `4. ${cue.en}` }));
  fireEvent.click(screen.getByRole("button", { name: "မူရင်းအသံ နားထောင်မည်" }));
  expect(audio.play).toHaveBeenCalled();
  expect(audio.currentTime).toBe(cue.start);
  audio.currentTime = cue.end + 0.01;
  fireEvent.timeUpdate(audio);
  expect(audio.pause).toHaveBeenCalled();
});

it("checks Unit 1 listening selections against the recording", () => {
  render(<Unit1ListeningSpeaking skill="listening" />);
  const check = screen.getByRole("button", { name: "Check selections" });
  expect(check).toBeDisabled();
  for (const index of [1, 3, 4, 5]) {
    fireEvent.click(screen.getAllByRole("checkbox")[index]);
  }
  fireEvent.click(check);
  expect(screen.getByRole("status")).toHaveTextContent("Matches the suggested selections.");

  const correct = [2, 1, 0, 1, 0];
  screen
    .getAllByRole("group")
    .filter((group) => group.tagName === "FIELDSET")
    .forEach((group, index) => {
      fireEvent.click(within(group).getAllByRole("radio")[correct[index]]);
    });
  fireEvent.click(screen.getByRole("button", { name: "Check answers" }));
  expect(screen.getByText("5 / 5 match the suggested answers.")).toBeVisible();
});
