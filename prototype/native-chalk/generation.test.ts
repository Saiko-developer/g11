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

describe("speech-first beat contract",()=>{
 const beatClip={title:"Can",reply:"Ready",segments:[
  {newBoard:true,boardTitle:"Can",boardPlan:"Title above example",beats:[
   {speech:"ဒီနေ့ Can ကို သင်ပါမယ်။",elements:[{type:"text",id:"one",x:70,y:100,text:"Can",size:"lg"}]},
   {speech:"He can lift that heavy box. ဒီဝါကျကို ကြည့်ပါ။",elements:[{type:"text",id:"two",x:70,y:210,text:"He can lift that heavy box."}]}
  ]},
  {newBoard:false,beats:[{speech:"ကဲ Base verb ပုံစံကို သတိထားပါ။",elements:[{type:"highlight",id:"three",target:"two",style:"underline"}]},
   {speech:"ကိုယ်တိုင် စမ်းရေးပါ။",elements:[]}]}
 ]};
 it("compiles exact spoken anchors with no copied cue strings or changed visual geometry",()=>{
  const result=parseNativeClip(JSON.stringify(beatClip));
  expect(result.beatCompiled).toBe(true);
  expect(result.clip.segments[0].narration).toBe(beatClip.segments[0].beats.map(b=>b.speech).join(" "));
  expect(result.clip.segments[0].elements[1]).toMatchObject({...beatClip.segments[0].beats[1].elements[0],cue:beatClip.segments[0].beats[1].speech});
  expect(result.clip.segments[1].elements[0]).toMatchObject({target:"two",cue:beatClip.segments[1].beats[0].speech});
 });
 it("rejects ambiguous speech and mixed legacy/beat structure",()=>{
  const bad=structuredClone(beatClip);bad.segments[0].beats[1].speech=bad.segments[0].beats[0].speech;
  expect(()=>parseNativeClip(JSON.stringify(bad))).toThrow("InvalidNativeClip");
  expect(()=>parseNativeClip(JSON.stringify({...beatClip,segments:[beatClip.segments[0],clip.segments[1]]}))).toThrow("InvalidNativeClip");
 });
 it("handles a closed reasoning prefix, but rejects incomplete JSON",()=>{
  expect(parseNativeClip("<think>internal</think>\n```json\n"+JSON.stringify(beatClip)+"\n```").beatCompiled).toBe(true);
  expect(()=>parseNativeClip("<think>internal"+JSON.stringify(beatClip))).toThrow("InvalidJSON");
 });
 it("retries malformed JSON using a smaller beat plan without a second provider",async()=>{
  const response=(raw:string)=>({raw,firstTextMs:5,inputTokens:20,outputTokens:30,totalTokens:50});
  const request=vi.fn().mockResolvedValueOnce(response("invalid json")).mockResolvedValueOnce(response(JSON.stringify(beatClip)));
  const result=await generateNativeClip([{id:"groq",request,timeoutMs:4000}],"rules","selected source",5000);
  expect(result.metrics).toMatchObject({provider:"groq",beatCompiled:true,regenerated:true,totalTokens:100});
  expect(request.mock.calls[1][0]).toContain("InvalidJSON");
  expect(request.mock.calls[1][1]).toBe("selected source");
 });
});
it("repairs literal newlines inside JSON strings without changing spoken text",()=>{
 const v=structuredClone(clip);v.segments[0].narration=v.segments[0].narration+"\n\n";
 const raw=JSON.stringify(v).replace(/\\n\\n/g,"\n\n");
 expect(parseNativeClip(raw)).toMatchObject({clip:v,repaired:true});
});
it("compiles an actual Unit 1 Writing task and keeps brainstorming separate from the answer",()=>{
 const source=fixture(lessons.find(l=>l.id==="writing-a")!);
 const task=source.segments[0].elements[1];
 expect(task.type).toBe("text");
 const raw={title:source.title,reply:"Ready",segments:[
  {newBoard:true,boardPlan:"Task above thinking prompts",boardTitle:source.title,beats:[
   {speech: "မေးခွန်းကို အရင်ဖတ်ပါ။ "+(task.type==="text"?task.text.replace(/\n/g," "):""),elements:[task]},
   {speech:"ကိုယ်ပိုင်အတွေးတွေကို စုစည်းကြည့်ပါ။",elements:[]}
  ]},
  {newBoard:false,beats:[{speech:"ဘယ်လိုအချက်မျိုးကို စဉ်းစားရမလဲ။",elements:[{type:"text",id:"brainstorm",x:70,y:420,text:"Brainstorm your own ideas"}]},
   {speech:"ကိုယ်တိုင် ရေးပြီး ပြန်စစ်ပါ။",elements:[]}]}
 ]};
 const result=parseNativeClip(JSON.stringify(raw));
 expect(result.beatCompiled).toBe(true);
 expect(result.clip.segments[0].elements[0]).toMatchObject({type:"text",text:task.type==="text"?task.text:""});
 expect(result.clip.segments[1].elements[0]).toMatchObject({text:"Brainstorm your own ideas"});
});
