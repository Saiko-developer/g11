import { describe,it,expect,vi } from "vitest";
import { MockLanguageModelV3,simulateReadableStream } from "ai/test";
import type { LanguageModelV3StreamPart } from "@ai-sdk/provider";
import { generateNativeClip,parseNativeClip,withinDeadline } from "./generation";
import { fixture } from "./fixture";
import { lessons } from "./catalog";
const clip=fixture(lessons[0]);
const json=JSON.stringify(clip);
function model(text:string){
 return new MockLanguageModelV3({doStream:async()=>({stream:simulateReadableStream<LanguageModelV3StreamPart>({chunks:[
  {type:"text-start",id:"clip"},
  {type:"text-delta",id:"clip",delta:text},
  {type:"text-end",id:"clip"},
  {type:"finish",finishReason:{unified:"stop",raw:undefined},usage:{inputTokens:{total:21,noCache:21,cacheRead:undefined,cacheWrite:undefined},outputTokens:{total:40,text:40,reasoning:undefined}}}
 ]})})});
}
describe("portable Chalk provider transport",()=>{
 it("parses validated JSON and only repairs fences and trailing commas",()=>{
  expect(parseNativeClip(json)).toEqual({clip,repaired:false});
  expect(parseNativeClip("```json\n"+json.slice(0,-1)+",}\n```")).toEqual({clip,repaired:true});
  expect(()=>parseNativeClip(json.slice(0,-1))).toThrow("InvalidJSON");
  expect(()=>parseNativeClip("")).toThrow("EmptyResponse");
 });
 it("never accepts invalid cues, layouts or unsafe drawing primitives",()=>{
  const bad=structuredClone(clip);bad.segments[0].elements[0].cue="not present";
  expect(()=>parseNativeClip(JSON.stringify(bad))).toThrow("InvalidNativeClip");
  const shape=structuredClone(clip);(shape.segments[0].elements[0] as any).type="icon";
  expect(()=>parseNativeClip(JSON.stringify(shape))).toThrow("InvalidNativeClip");
 });
 it("hard-stops a provider which ignores abort and falls through",async()=>{
  vi.useFakeTimers();
  try {
    let signal:AbortSignal|undefined;
    const hanging=new MockLanguageModelV3({doStream:async opts=>{signal=opts.abortSignal;return new Promise(()=>{})}});
    const good=model(json);
    const promise=generateNativeClip([{id:"router",model:hanging,timeoutMs:30},{id:"gemini",model:good,timeoutMs:1000}],"native chalk","lesson",2000);
    await vi.advanceTimersByTimeAsync(35);
    await vi.runAllTimersAsync();
    // Mock SDK timers and first-byte latency are independent of provider cancellation.
    const result=await promise;
    expect(result.clip).toEqual(clip);
    expect(result.metrics.provider).toBe("gemini");
    expect(result.metrics.diagnostics[0].reason).toBe("TimeoutError");
    expect(signal?.aborted).toBe(true);
  }finally{vi.useRealTimers()}
 });
 it("rejects malformed provider output and succeeds with ordinary text JSON fallback",async()=>{
  const result=await generateNativeClip([{id:"invalid",model:model("no JSON"),timeoutMs:1000},{id:"valid",model:model(json),timeoutMs:1000}],"native chalk","lesson",3000);
  expect(result.metrics.provider).toBe("valid");
  expect(result.metrics.inputTokens).toBe(21);
  expect(result.metrics.outputTokens).toBe(40);
  expect(result.metrics.diagnostics[0].reason).toBe("InvalidJSON");
  expect(result.clip).toEqual(clip);
 });
 it("enforces a hard deadline even when a promise never responds",async()=>{
  let signal:AbortSignal|undefined;
  await expect(withinDeadline(15,s=>{signal=s;return new Promise(()=>{})})).rejects.toThrow("TimeoutError");
  expect(signal?.aborted).toBe(true);
 });
});
