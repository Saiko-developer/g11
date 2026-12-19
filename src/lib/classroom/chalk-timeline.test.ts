import { describe, expect, it } from "vitest";
import { cueFraction, visibleAt, visualTimeline } from "./chalk-timeline";

describe("Chalk media-time adapter", () => {
  it("matches exact mixed-language and Myanmar cues without discarding Burmese marks", () => {
    const narration = "ပထမဆုံး နာမ်ကို ကြည့်ပါ။ Then look at the phrase. အပိုရှင်းချက်ကို စစ်ပါ။";
    expect(cueFraction(narration, "နာမ်ကို")).toBeGreaterThan(0);
    expect(cueFraction(narration, "Then look at the phrase")).toBeGreaterThan(0);
    expect(cueFraction(narration, "အပိုရှင်းချက်ကို")).toBeGreaterThan(0.5);
    expect(cueFraction("the teacher", "he")).toBeNull();
    expect(cueFraction("noun noun", "noun")).toBeNull();
    expect(cueFraction("မြန်မာစာ မြန်မာစာ", "မြန်မာစာ")).toBeNull();
  });
  it("reveals and rewinds from actual media time with no independent timer", () => {
    const timeline = visualTimeline(
      [{ anchors: ["First"] }, { anchors: ["later"] }],
      "First point then later",
      20,
    );
    const laterStart = timeline[1].start;
    expect(laterStart).toBeGreaterThan(10);
    expect(visibleAt(timeline, 0)[1].visible).toBe(false);
    expect(visibleAt(timeline, laterStart + 0.2)[1].progress).toBeGreaterThan(0);
    expect(visibleAt(timeline, laterStart + 0.2)[1].progress).toBeLessThan(1);
    expect(visibleAt(timeline, 20)[1].progress).toBe(1);
    expect(visibleAt(timeline, 0)[1].visible).toBe(false);
  });
  it("does not invent timing from missing cues, ambiguous phrases or missing duration", () => {
    expect(
      visibleAt(visualTimeline([{ anchors: ["absent"] }], "actual words", 20), 0)[0],
    ).toMatchObject({ visible: true, progress: 1 });
    expect(visualTimeline([{ anchors: ["actual"] }], "actual words", NaN)[0].timed).toBe(false);
    expect(visualTimeline([{ anchors: ["actual"] }], "actual words", 0)[0].timed).toBe(false);
  });
});

describe("Teacher-reviewed recording marks",()=>{
  it("uses a real reviewed mark rather than proportional character timing, including when seeking backwards",()=>{
    const narration="First idea. Middle example. Last idea.";
    const marks=[{anchor:"Middle example",startSeconds:14}];
    const timeline=visualTimeline([{anchors:["Middle example"]},{anchors:["Last idea"]}],narration,20,marks);
    expect(timeline[0].start).toBeCloseTo(13.85);
    expect(timeline[1].start).toBeGreaterThan(timeline[0].start);
    expect(visibleAt(timeline,15)[0].visible).toBe(true);
    expect(visibleAt(timeline,10)[0].visible).toBe(false);
  });
  it("ignores ambiguous and out-of-range calibration",()=>{
    const narration="first first then middle";
    const items=[{anchors:["middle"]}];
    expect(visualTimeline(items,narration,10,[{anchor:"first",startSeconds:8},{anchor:"middle",startSeconds:30}]))
      .toEqual(visualTimeline(items,narration,10));
  });
});
