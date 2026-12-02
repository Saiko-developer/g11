import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GrammarScriptView } from "@/components/lesson/GrammarScriptView";
import { unit1Grammar } from "@/data/grade12/unit1-grammar";
import core from "@/data/grade12/unit1-core.json";
import {
  readingPhraseTranslations,
  type ReadingPhrase,
} from "@/data/grade12/reading-phrase-translations";
import { readingTranslation } from "@/data/grade12/unit1-support";
import { unit1Sections } from "@/data/grade12/unit1";
import { Unit1Lesson } from "./Unit1Lesson";
import { TextbookUnitLesson } from "./TextbookUnitLesson";
import { AdditionalTextbookLesson } from "./AdditionalTextbookLesson";

afterEach(cleanup);

it("uses separate passage and exercise translation controls and keeps sentence structure help", () => {
  render(<Unit1Lesson section={unit1Sections[0]} />);
  const first = within(screen.getByRole("region", { name: "Paragraph 1" }));
  const second = within(screen.getByRole("region", { name: "Paragraph 2" }));
  const passage = screen.getByRole("button", { name: "Myanmar translation for Reading passage" });
  const exercises = screen.getByRole("button", { name: "Myanmar translation for Comprehension" });
  expect(first.queryByText(/အပြုအမူပုံစံဆိုသည်မှာ/)).not.toBeInTheDocument();
  fireEvent.click(passage);
  expect(passage).toHaveAttribute("aria-pressed", "true");
  expect(first.getByText(/အပြုအမူပုံစံဆိုသည်မှာ/)).toBeVisible();
  expect(second.getByText((_, element) => element?.getAttribute("lang") === "my")).toBeVisible();
  expect(exercises).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(exercises);
  expect(
    within(screen.getByRole("region", { name: "Comprehension" })).getAllByText(
      (_, element) => element?.getAttribute("lang") === "my" && element?.tagName === "P",
    ).length,
  ).toBeGreaterThan(27);
  expect(first.queryByRole("button", { name: "Sentence Structure" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Translate question" })).not.toBeInTheDocument();
  fireEvent.click(passage);
  expect(first.queryByText(/အပြုအမူပုံစံဆိုသည်မှာ/)).not.toBeInTheDocument();
  expect(exercises).toHaveAttribute("aria-pressed", "true");
  expect(screen.getAllByRole("button", { name: "Sentence Structure" })).toHaveLength(10);
  fireEvent.click(screen.getAllByRole("button", { name: "Sentence Structure" })[0]);
  expect(screen.getByText(/ကွာခြားချက်ကို မေးထားသည်/)).toBeInTheDocument();
});

it("preserves every English sentence and word in the phrase translation", () => {
  const source = core.paragraphs[0].replaceAll("**", "");
  const sentences = readingPhraseTranslations[1][1]
    .flat()
    .map((sentence) => sentence.map(({ en }) => en).join(" "));
  expect(sentences).toEqual(source.split(/(?<=\.) /));
});

it("switches each paragraph between original and annotated text independently", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  try {
    render(<Unit1Lesson section={unit1Sections[0]} />);
    const firstParagraph = screen.getByRole("region", { name: "Paragraph 1" });
    const card = within(firstParagraph);
    const original = () => firstParagraph.querySelector('div[lang="en"]');
    const phraseToggle = card.getByRole("button", { name: "Phrase by Phrase" });
    const translation = card.getByRole("button", { name: "Myanmar translation for Paragraph 1" });
    const paneTranslation = screen.getByRole("button", {
      name: "Myanmar translation for Reading passage",
    });
    const phrases: readonly ReadingPhrase[] = readingPhraseTranslations[1][1].flat(2);
    expect(screen.getAllByRole("button", { name: "Phrase by Phrase" })).toHaveLength(
      core.paragraphs.length,
    );
    const secondParagraph = screen.getByRole("region", { name: "Paragraph 2" });
    const secondCard = within(secondParagraph);
    const secondOriginal = () => secondParagraph.querySelector('div[lang="en"]');
    const secondToggle = secondCard.getByRole("button", { name: "Phrase by Phrase" });
    expect(phraseToggle).toHaveAttribute("aria-expanded", "false");
    expect(original()).toBeVisible();
    expect(original()).toHaveTextContent(core.paragraphs[0].replaceAll("**", ""));
    expect(card.queryByText(phrases[0].my)).not.toBeInTheDocument();

    fireEvent.click(phraseToggle);
    expect(phraseToggle).toHaveAttribute("aria-expanded", "true");
    expect(original()).not.toBeInTheDocument();
    expect(secondOriginal()).toBeVisible();
    const panel = document.getElementById(phraseToggle.getAttribute("aria-controls")!);
    expect(panel).toBeVisible();
    expect(panel?.querySelectorAll("p")).toHaveLength(4);
    const english = Array.from(panel!.querySelectorAll('strong[lang="en"]'));
    expect(
      english.map((phrase) =>
        Array.from(phrase.childNodes)
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent)
          .join("")
          .replace(/ +/g, " ")
          .replace(/ +([,.])/g, "$1")
          .trim(),
      ),
    ).toEqual(phrases.map(({ en }) => en));
    expect(english.map((phrase) => phrase.querySelector('[lang="my"]')?.textContent)).toEqual(
      phrases.map(({ pronunciation }) => pronunciation?.my),
    );
    const meanings = english.map((phrase) => phrase.nextElementSibling);
    expect(meanings.map((meaning) => meaning?.textContent)).toEqual(phrases.map(({ my }) => my));
    expect(meanings[0]).toHaveClass("row-start-1", "text-sky-800");
    expect(english[1].querySelector('[lang="my"]')).toHaveClass("text-rose-800");
    expect(card.queryByText(readingTranslation[0])).not.toBeInTheDocument();
    expect(secondToggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(secondToggle);
    expect(secondCard.getByText("အိမ်မှာဖြစ်စေ", { exact: false })).toBeVisible();
    expect(secondOriginal()).not.toBeInTheDocument();
    expect(phraseToggle).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(translation);
    expect(card.getByText(readingTranslation[0])).toBeVisible();
    expect(screen.queryByText(readingTranslation[1])).not.toBeInTheDocument();
    fireEvent.click(translation);
    expect(card.queryByText(readingTranslation[0])).not.toBeInTheDocument();

    fireEvent.click(paneTranslation);
    expect(card.getByText(readingTranslation[0])).toBeVisible();
    expect(screen.getByText(readingTranslation[1])).toBeVisible();
    expect(card.getByText(phrases[0].my)).toBeVisible();
    fireEvent.click(phraseToggle);
    expect(card.queryByText(phrases[0].my)).not.toBeInTheDocument();
    expect(panel).not.toBeVisible();
    expect(original()).toBeVisible();
    expect(secondOriginal()).not.toBeInTheDocument();
    expect(card.getByText(readingTranslation[0])).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([2, 12] as const)("replaces and restores the original paragraph in Unit %i", (unit) => {
  render(
    unit === 2 ? (
      <TextbookUnitLesson unit={unit} skill="reading" />
    ) : (
      <AdditionalTextbookLesson unit={unit} skill="reading" />
    ),
  );
  const paragraph = screen.getByRole("region", { name: "Reading paragraph 1" });
  const toggle = within(paragraph).getByRole("button", { name: "Phrase by Phrase" });
  const original = () => paragraph.querySelector('div[lang="en"]');
  const annotations = document.getElementById(toggle.getAttribute("aria-controls")!);

  expect(original()).toBeVisible();
  expect(annotations).not.toBeVisible();
  fireEvent.click(toggle);
  expect(original()).not.toBeInTheDocument();
  expect(annotations).toBeVisible();
  fireEvent.click(toggle);
  expect(original()).toBeVisible();
  expect(annotations).not.toBeVisible();
});

it.each([
  [0, ["A.", "B.", "C."]],
  [1, ["A.", "B.", "C."]],
  [2, ["A.", "B."]],
  [3, ["A.", "B."]],
] as const)("renders all exercise groups for section index %s", (index, labels) => {
  render(<Unit1Lesson section={unit1Sections[index]} />);
  expect(
    screen
      .getAllByRole("heading", { level: 3 })
      .filter((h) => /^[A-E]\./.test(h.textContent ?? ""))
      .map((h) => h.textContent?.slice(0, 2)),
  ).toEqual(labels);
});

it("keeps both pre-reading activities interactive and all comprehension questions available", () => {
  render(<Unit1Lesson section={unit1Sections[0]} />);
  fireEvent.click(screen.getByText("Pre-reading"));
  const choices = screen.getAllByRole("combobox");
  expect(choices).toHaveLength(24);
  fireEvent.change(choices[0], { target: { value: "Very polite" } });
  expect(choices[0]).toHaveValue("Very polite");
  expect(screen.getAllByRole("button", { name: "Reveal answer" })).toHaveLength(24);
});

it("checks vocabulary matching by choice and leaves four entries per column to complete", () => {
  render(<Unit1Lesson section={unit1Sections[1]} />);
  expect(screen.getByRole("button", { name: "Speak role model" })).toBeInTheDocument();
  expect(screen.getByText("အတုယူစရာ စံနမူနာရှင်")).toBeInTheDocument();
  const match = screen.getByRole("combobox", { name: "Match key" });
  expect(screen.getAllByRole("combobox")).toHaveLength(10);
  fireEvent.change(match, { target: { value: "i) player" } });
  fireEvent.click(screen.getAllByRole("button", { name: "Check Answer" })[0]);
  expect(screen.getByRole("status")).toHaveTextContent("Matches the suggested answer.");
  expect(screen.getAllByRole("textbox", { name: /Compound nouns [2-5]/ })).toHaveLength(4);
  expect(screen.getAllByRole("textbox", { name: /Compound adjectives [2-5]/ })).toHaveLength(4);
});

it("provides all ten modal blanks and six original-sentence inputs", () => {
  render(<Unit1Lesson section={unit1Sections[2]} />);
  fireEvent.click(screen.getAllByRole("button", { name: "Text Explanation" })[0]);
  expect(screen.getByText("Can I take your umbrella?")).toBeInTheDocument();
  expect(screen.getAllByRole("combobox")).toHaveLength(10);
  expect(screen.getAllByRole("textbox", { name: /Sentence [1-6]/ })).toHaveLength(6);
});

it("offers the shared oral and video sections for Grade 12 grammar", () => {
  render(<Unit1Lesson section={unit1Sections[2]} />);
  expect(screen.getAllByRole("button", { name: "Oral Explanation" })).toHaveLength(3);
  const video = within(screen.getByRole("region", { name: "Grammar video explanation" }));
  expect(video.getByText("Video Lesson")).toBeInTheDocument();
  expect(video.getByText("ဗီဒီယို မထည့်ရသေးပါ။")).toBeInTheDocument();
  expect(video.queryByRole("button")).not.toBeInTheDocument();
});

it("requests the Audio Manager clip when Oral Explanation opens", async () => {
  const fetchAudio = vi.fn().mockResolvedValue(new Response("Unavailable", { status: 503 }));
  vi.stubGlobal("fetch", fetchAudio);
  try {
    render(<Unit1Lesson section={unit1Sections[2]} />);
    expect(fetchAudio).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "Oral Explanation" })[0]);
    await screen.findByText(/အသံ ဖွင့်၍ မရပါ/);
    expect(fetchAudio).toHaveBeenCalledWith(
      "/api/tts",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ grade12Grammar: { lessonId: "grade12-unit1-can", index: 0 } }),
      }),
    );
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([
  ["grade12-unit1-can", 1],
  ["grade12-unit2-defining", 0.95],
  ["grade12-unit2-non-defining", 0.95],
  ["grade12-unit4-adjective-prepositions", 0.95],
  ["grade12-unit11-as-if", 1],
  ["grade12-unit12-relatives", 1],
])("plays and highlights each approved %s clip at %sx", async (id, playbackRate) => {
  const players: TestAudio[] = [];
  class TestAudio {
    paused = true;
    defaultPlaybackRate = 1;
    playbackRate = 1;
    duration = 100;
    currentTime = 0;
    ontimeupdate: (() => void) | null = null;
    startedAt: number[] = [];
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor() { players.push(this); }
    async play() {
      this.startedAt.push(this.playbackRate);
      this.paused = false;
    }
    pause() { this.paused = true; }
    end() {
      this.paused = true;
      this.onended?.();
    }
  }
  vi.stubGlobal("Audio", TestAudio);
  const oldCreate = URL.createObjectURL;
  const oldRevoke = URL.revokeObjectURL;
  URL.createObjectURL = vi.fn(() => "blob:voice");
  URL.revokeObjectURL = vi.fn();
  const fetchAudio = vi.fn(async (_url: string, init: RequestInit) => {
    const index = JSON.parse(String(init.body)).grade12Grammar.index;
    return new Response("audio", {
      headers: {
        "X-Lesson-Audio": "approved-mp3",
        "X-Lesson-Support": encodeURIComponent(JSON.stringify([{ sentence: index === 0 ? "You can lift that box." : "She can play the piano.", start: 0 }, ...(index === 0 ? [{ sentence: "You can ask for permission.", start: 0.5 }] : [])])),
        ...(index === 0 && id === "grade12-unit2-non-defining" ? {
          "X-Lesson-Timeline": encodeURIComponent(JSON.stringify({
            duration: 100,
            cues: [
              { atSeconds: 0, title: "Ability", rule: unit1Grammar.sections[0].oral.note.ideaMy, sentence: "You can lift that box." },
              { atSeconds: 55, title: "Permission", rule: "ခွင့်တောင်းဖို့ သုံးနိုင်ပါတယ်။", sentence: "You can ask for permission." },
            ],
          })),
        } : {}),
        "X-Lesson-Note": "hidden transcript",
      },
    });
  });
  vi.stubGlobal("fetch", fetchAudio);
  try {
    const original = unit1Grammar.sections[0];
    const sentence = "ဒီဝါကျကို ဖတ်ကြည့်ရအောင်။ ".repeat(25);
    const grammar = { ...unit1Grammar, sections: [{
      ...original,
      id,
      oral: { ...original.oral, scriptMy: sentence.repeat(2) },
    }] };
    render(<GrammarScriptView grammar={grammar} />);
    fireEvent.click(screen.getByRole("button", { name: "Oral Explanation" }));
    const current = await screen.findByRole("region", { name: "Current grammar clip note" });
    const first = within(current).getByText(original.oral.note.ideaMy);
    expect(first).toHaveAttribute("aria-current", "true");
    expect(fetchAudio.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(within(current).queryByText(/play the piano/)).toBeNull();
    expect(screen.queryByText("hidden transcript")).toBeNull();
    expect(within(current).getAllByText("can", { selector: "mark" }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Pause explanation" }));
    expect(first).not.toHaveAttribute("aria-current");
    fireEvent.click(screen.getByRole("button", { name: "Play explanation" }));
    await act(async () => { players[0].currentTime = 54; players[0].ontimeupdate?.(); });
    if (id === "grade12-unit2-non-defining") {
      expect(within(current).getByText("Ability")).toBeVisible();
      await act(async () => { players[0].currentTime = 55; players[0].ontimeupdate?.(); });
      expect(within(current).getByText("Permission")).toBeVisible();
    } else {
      expect(players[0].ontimeupdate).toBeNull();
    }
    expect(within(current).getByText(/ask for permission/)).toBeVisible();
    await act(async () => players[0].end());
    expect(await within(current).findByText(/play the piano/)).toBeVisible();
    expect(within(current).getByText(original.oral.note.ideaMy)).toHaveAttribute("aria-current", "true");
    expect(players.slice(0, 2).map((player) => player.defaultPlaybackRate)).toEqual([playbackRate, playbackRate]);
    expect(players.slice(0, 2).map((player) => player.startedAt)).toEqual([[playbackRate, playbackRate], [playbackRate]]);
  } finally {
    cleanup();
    vi.unstubAllGlobals();
    URL.createObjectURL = oldCreate;
    URL.revokeObjectURL = oldRevoke;
  }
});

it("translates grammar instructions and individual modal blanks without revealing answers", () => {
  render(<Unit1Lesson section={unit1Sections[2]} />);
  const instructions = screen.getAllByRole("button", { name: "Translate instructions" });
  expect(instructions).toHaveLength(2);
  fireEvent.click(instructions[1]);
  expect(screen.getByText(/ကိုယ်ပိုင်ဝါကျ ခြောက်ကြောင်း ရေးပါ/)).toBeVisible();
  const sentences = screen.getAllByRole("button", { name: "Translate sentence" });
  expect(sentences).toHaveLength(10);
  fireEvent.click(sentences[1]);
  expect(screen.getByText("သင် မော်တော်ဆိုင်ကယ် မောင်း ______ သလား။")).toBeVisible();
  expect(screen.queryByText(/Suggested answer/)).not.toBeInTheDocument();
});
