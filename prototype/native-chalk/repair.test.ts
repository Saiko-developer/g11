import {describe,it,expect,vi} from "vitest";
import {fixture} from "./fixture";
import {lessons} from "./catalog";
import {generateNativeClip,parseNativeClip,type RawClipResponse} from "./generation";
import {validate} from "./contract";
import {cueFraction} from "./timeline";

const fresh=()=>structuredClone(fixture(lessons[0]));
describe("Native Chalk visual metadata recovery",()=>{
 it("repairs missing IDs and cues on the additional strokes, without modifying narration or visible text",()=>{
  const clip=fresh(),original=fresh();
  const e=clip.segments[1].elements[3] as any;
  delete e.id;delete e.cue;
  const text=clip.segments[1].elements[4] as any;
  delete text.id;delete text.cue;
  // Preserve a referenced ID: the highlight can only be remapped when it
  // identifies the real target, so omit the unrelated test highlight.
  clip.segments[1].elements.pop();original.segments[1].elements.pop();
  const result=parseNativeClip(JSON.stringify(clip));
  expect(result.visualRepairs).toMatchObject({ids:2,cues:2,attachedCues:1});
  expect(result.clip.segments.map(s=>s.narration)).toEqual(original.segments.map(s=>s.narration));
  expect(result.clip.segments[1].elements.map(e=>e.type)).toEqual(original.segments[1].elements.map(e=>e.type));
  for(const s of result.clip.segments)for(const e of s.elements)expect(cueFraction(s.narration,e.cue)).not.toBeNull();
  expect(()=>validate(result.clip)).not.toThrow();
 });
 it("normalizes case and whitespace and restores actual narration order",()=>{
  const clip=fresh();
  const els=clip.segments[1].elements;
  els[2].cue="MODAL   VERB";
  [els[0],els[2]]=[els[2],els[0]];
  const result=parseNativeClip(JSON.stringify(clip));
  expect(result.visualRepairs).toMatchObject({cues:1,reordered:1});
  expect(result.clip).toEqual(fresh());
 });
 it("recovers a wrong cue only if its own displayed label is spoken",()=>{
  const clip=fresh();clip.segments[1].elements[0].cue="wrong paraphrase";
  const result=parseNativeClip(JSON.stringify(clip));
  expect(result.visualRepairs?.cues).toBe(1);
  expect(result.clip.segments[1].elements[0].cue).toBe("Subject");
 });
 it("supports explicit underline alias, numeric/duplicate ids and same-board reference mapping",()=>{
  const clip=fresh();
  const els=clip.segments[1].elements as any[];
  els[0].id="title"; // earlier segment used title; no reference to this duplicate.
  els[4].id=42;els[5].target=42;els[5].type="underline";delete els[5].style;
  const result=parseNativeClip(JSON.stringify(clip));
  expect(result.visualRepairs).toMatchObject({aliases:1});
  expect(result.clip.segments[1].elements[5]).toMatchObject({type:"highlight",target:"42",style:"underline"});
  expect(()=>validate(result.clip)).not.toThrow();
 });
 it("does not repair an invented spoken cue or guess an ambiguous highlight target",()=>{
  const clip=fresh();clip.segments[0].elements[0].cue="completely absent";
  expect(()=>parseNativeClip(JSON.stringify(clip))).toThrow("InvalidNativeClip");
  const bad=fresh();(bad.segments[1].elements[3] as any).id="v";
  expect(()=>parseNativeClip(JSON.stringify(bad))).toThrow("InvalidNativeClip");
 });
 it("does not invent primary text timing or accept unsupported drawing types",()=>{
  const bad=fresh();const e=bad.segments[0].elements[0] as any; delete e.cue;
  expect(()=>parseNativeClip(JSON.stringify(bad))).toThrow("InvalidNativeClip");
  const shape=fresh();(shape.segments[0].elements[0] as any).type="sketch";
  expect(()=>parseNativeClip(JSON.stringify(shape))).toThrow("InvalidNativeClip");
 });
 it("retries a fast invalid provider once with specific correction and aggregates both token usages",async()=>{
  const invalid=fresh();invalid.segments[0].elements[0].cue="not spoken";
  const make=(raw:string):RawClipResponse=>({raw,firstTextMs:null,inputTokens:20,outputTokens:40,totalTokens:60});
  const request=vi.fn().mockResolvedValueOnce(make(JSON.stringify(invalid))).mockResolvedValueOnce(make(JSON.stringify(fresh())));
  const result=await generateNativeClip([{id:"groq",timeoutMs:3000,request}],"rules","selected source",4000);
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1][0]).toContain("Cue not found: segments.0.elements.0");
  expect(request.mock.calls[1][1]).toBe("selected source");
  expect(result.clip).toEqual(fresh());
  expect(result.metrics).toMatchObject({provider:"groq",regenerated:true,inputTokens:40,outputTokens:80,totalTokens:120});
 });
});
