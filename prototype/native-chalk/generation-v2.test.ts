import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {generateV2Segment,adaptiveBudget,resetV2ProviderHealth} from "./generation-v2";
import {parseV2Segment,lessonStages,assembleV2} from "./segment-v2";
import {lessons} from "./catalog";
import type {PilotProvider,RawClipResponse} from "./generation";
import {visibleAt,buildTimeline} from "./timeline";

const stage=lessonStages(lessons[0])[0];
const explanation="ဒီဝါကျကို သေချာလေ့လာပါ။ ဘာကြောင့် ဒီပုံစံကို ရွေးရသလဲဆိုတာ အဓိပ္ပာယ်နဲ့ တွဲပြီး စဉ်းစားကြည့်ပါ။ ကြိယာရဲ့ မူရင်းပုံစံကို အဓိကထားကြည့်ရပါတယ်။";
const further="ဥပမာကို ကြည့်ပြီး ကိုယ်တိုင် ဝါကျတစ်ကြောင်း ဖန်တီးကြည့်ပါ။";
const raw=JSON.stringify({beats:[{say:explanation,show:"Subject + modal + base verb",mark:"underline"},{say:further,show:"Try your own example",arrow:true}]});
const response=(text=raw):RawClipResponse=>({raw:text,firstTextMs:1,inputTokens:10,outputTokens:20,totalTokens:30});
const provider=(id:string,request:PilotProvider["request"],timeoutMs=20000):PilotProvider=>({id,request:request!,timeoutMs});
beforeEach(()=>resetV2ProviderHealth());
afterEach(()=>{vi.useRealTimers();resetV2ProviderHealth()});
it("compiles succinct speech-first beats into validated ordered geometry and exact cue timing",()=>{
 const {segment,repaired}=parseV2Segment(raw,stage,0);
 expect(repaired).toBe(false);expect(segment.narration).toBe(explanation+" "+further);
 expect(segment.elements.map(e=>e.type)).toEqual(["text","highlight","arrow","text"]);
 expect(segment.elements.every(e=>segment.narration.includes(e.cue))).toBe(true);
 expect(new Set(segment.elements.map(e=>e.id)).size).toBe(segment.elements.length);
 const timeline=buildTimeline([segment],[15]);
 expect(visibleAt(timeline,1).items.some(e=>e.el.type==="arrow")).toBe(false);
 expect(visibleAt(timeline,14).items.some(e=>e.el.type==="arrow")).toBe(true);
});
it("handles closed fences, trailing commas, and unambiguous aliases without rewriting speech",()=>{
 const fixed=parseV2Segment(" ```json\n"+JSON.stringify({segment:{beats:[{speech:explanation+" "+further,board:"Modal auxiliary"}]}}).replace(/\}\]\}\}$/,"},],},}")+"\n```",stage,0);
 expect(fixed.repaired).toBe(true);expect(fixed.segment.narration).toBe(explanation+" "+further);
 expect(()=>parseV2Segment(raw.slice(0,-5),stage,0)).toThrow("InvalidJSON");
 expect(()=>parseV2Segment(JSON.stringify({beats:[{say:explanation,show:"A"},{say:explanation,show:"B"}]}),stage,0)).toThrow("InvalidNativeClip");
 expect(()=>parseV2Segment(JSON.stringify({beats:[{say:explanation+" "+further,show:"A",speech:"Different"}]}),stage,0)).toThrow("InvalidNativeClip");
});
it("safely disambiguates a repeated spoken cue using its exact following context and omits empty optional fields",()=>{
 const text=JSON.stringify({beats:[{say:explanation,show:"First line"},{say:explanation,show:"Second line"},{say:further,show:null,arrow:null,mark:null}]});
 const result=parseV2Segment(text,stage,0);
 expect(result.repaired).toBe(true);
 const second=result.segment.elements[1];
 expect(result.segment.narration.indexOf(second.cue)).toBe(explanation.length+1);
 expect(second.cue).toBe(explanation+" "+further);
});
it("covers every selected modal example in 4–6 concept-sized stages and refuses missing textbook examples",()=>{
 for(const lesson of lessons){
  const stages=lessonStages(lesson);
  expect(stages.length).toBeGreaterThanOrEqual(4);expect(stages.length).toBeLessThanOrEqual(6);
  const segments=stages.map((s,i)=>{
   const show=s.examples?.join("\n")??s.title;
   const speech=(s.examples?.join(" ")??"")+" "+explanation+" "+further;
   return parseV2Segment(JSON.stringify({beats:[{say:speech,show}]}),s,i).segment;
  });
  expect(assembleV2(lesson,segments).segments).toHaveLength(stages.length);
 }
 const exact=lessonStages(lessons[0])[1];
 expect(()=>parseV2Segment(raw,exact,1)).toThrow("IncompleteTeaching");
});
it("repairs a malformed completion once, then fails over after 429 without replaying the limited provider",async()=>{
 const a=vi.fn().mockResolvedValueOnce(response("not JSON")).mockRejectedValueOnce(Object.assign(Error("limited"),{statusCode:429,retryAfter:"60"}));
 const b=vi.fn().mockResolvedValue(response());
 const providers=[provider("groq/qwen",a),provider("gemini/lite",b)];
 const first=await generateV2Segment(providers,"rules","textbook",stage,0);
 expect(first.metrics.provider).toBe("gemini/lite");
 expect(first.metrics.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({reason:"InvalidJSON"}),expect.objectContaining({status:429,retryAfterMs:60000})]));
 expect(a).toHaveBeenCalledTimes(2);
 expect(a.mock.calls[0][3]).toEqual({maxTokens:2200,jsonOutput:true});
 const second=await generateV2Segment(providers,"rules","textbook",stage,1);
 expect(second.metrics.provider).toBe("gemini/lite");expect(a).toHaveBeenCalledTimes(2);
 expect(second.metrics.diagnostics).toContainEqual(expect.objectContaining({provider:"groq/qwen",reason:"ProviderCooldown"}));
});
it("reserves time for fallback providers even after a timeout and adapts to observed speed",async()=>{
 expect(adaptiveBudget(provider("first",vi.fn(),30000),68000,6)).toBeLessThanOrEqual(27500);
 expect(adaptiveBudget(provider("first",vi.fn(),30000),68000,0,3000)).toBe(12000);
 vi.useFakeTimers();
 const slow=vi.fn((_s,_p,signal:AbortSignal)=>new Promise<RawClipResponse>((_,reject)=>signal.addEventListener("abort",()=>reject(Error("aborted")))));
 const last=vi.fn().mockResolvedValue(response());
 const promise=generateV2Segment([provider("slow",slow),provider("kilo/free",last)],"rules","textbook",stage,0,{budgetMs:14000});
 const settled=promise.then(v=>v,e=>{throw e});
 await vi.advanceTimersByTimeAsync(8000);
 const result=await settled;
 expect(result.metrics.provider).toBe("kilo/free");expect(slow).toHaveBeenCalledTimes(1);expect(last).toHaveBeenCalledTimes(1);
 expect(result.metrics.diagnostics).toContainEqual(expect.objectContaining({provider:"slow",reason:"TimeoutError"}));
});
