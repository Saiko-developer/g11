import {describe,it,expect} from "vitest";
import {captionAt,narrationCaptions} from "./narration-captions";
describe("Reading captions",()=>{
 it("keeps bilingual text exact and chooses an approximate cue using actual audio time",()=>{
  const text="The noun is a person. နာမ်ဆိုတာ လူတစ်ယောက်ကို ဖော်ပြပါတယ်။ The next phrase adds details.";
  const cues=narrationCaptions(text);
  expect(cues.join(" ")).toBe(text);
  expect(captionAt(cues,0,30)).toBe(cues[0]);
  expect(captionAt(cues,30,30)).toBe(cues.at(-1));
  expect(captionAt(cues,0,0)).toBe(cues[0]);
 });
 it("keeps long scripts in multiple readable cues and handles seeking backward",()=>{
  const cues=narrationCaptions("This is our example. ".repeat(20));
  expect(cues.length).toBeGreaterThan(2);
  expect(cues.every(c=>c.length<=110)).toBe(true);
  expect(captionAt(cues,NaN,100)).toBe(cues[0]);
 });
});
