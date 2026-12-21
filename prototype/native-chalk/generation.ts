// Provider transport for the native Chalk clip. Keep the renderer and strict
// contract unchanged; don't send a giant discriminated-union response schema
// to routers which may silently ignore or reject JSON-schema output mode.
import { streamText, type LanguageModel } from "ai";
import { validate } from "./contract";
import type { Clip } from "./schema";

export const CLIP_FORMAT = `Return exactly ONE JSON object (no markdown, no prose).
Keys: title (string), reply (short string), segments (array of 2–3 complete teaching segments).
Each segment has newBoard (boolean), narration (natural Burmese-English spoken text, max 650 characters), elements (1–5 objects).
First segment MUST have newBoard:true, boardTitle (string), boardPlan (string explaining positions). Subsequent segments use newBoard:false on the same board.
Each element has type, id (unique string), cue (exact substring of this segment's narration, in order), optional color ink/blue/red/green/orange/purple.
Permitted types and additional fields:
text: x,y,text, optional size sm/md/lg/xl, align start/middle/end.
line/arrow/brace/curve: x1,y1,x2,y2; optional label. rect: x,y,w,h, optional label.
highlight: target (earlier element id on current board), style underline/box/circle. Underline is a highlight STYLE, NOT an element type.
Coordinates x 40–960, y 40–570. Use short text, leave margins; no overlap.
Minimal example of the shape (not lesson content): {"title":"Example","reply":"Let's learn.","segments":[{"newBoard":true,"boardTitle":"Example","boardPlan":"Sentence at 70,100; annotation below.","narration":"ဒီမှာ Example ဆိုတဲ့ စကားလုံးကို ကြည့်ပါ။","elements":[{"type":"text","id":"t1","cue":"Example","x":70,"y":100,"text":"Example","size":"md"}]}]}
Preserve teaching content in the selected source. Do not copy the sample content. Never truncate the JSON; finish every segment and close all arrays and objects.`;

export class NoNativeProviderError extends Error {}
export class ClipResponseError extends Error {
 constructor(public readonly reason:string, public readonly detail?:string){super(reason);this.name="ClipResponseError";}
}

// Fix only trailing separators outside strings. Never invent missing content,
// repair cue meaning, accept truncated JSON, or turn arbitrary text into a lesson.
function removeTrailingCommas(text:string){
 let result="", quoted=false, escaped=false;
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(quoted){result+=ch;if(escaped)escaped=false;else if(ch==="\\")escaped=true;else if(ch==='"')quoted=false;continue}
  if(ch==='"'){quoted=true;result+=ch;continue}
  if(ch==="," && /^\s*[}\]]/.test(text.slice(i+1)))continue;
  result+=ch;
 }
 return result;
}
export function parseNativeClip(raw:string):{clip:Clip;repaired:boolean}{
 let text=raw.trim().replace(/^\uFEFF/,""),repaired=false;
 const fence=/^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
 if(fence){text=fence[1].trim();repaired=true}
 if(!text)throw new ClipResponseError("EmptyResponse");
 if(text.length>100000)throw new ClipResponseError("ResponseTooLarge");
 let value:unknown;
 try{value=JSON.parse(text)}catch{
  const fixed=removeTrailingCommas(text);
  try{value=JSON.parse(fixed);repaired=true}catch{throw new ClipResponseError("InvalidJSON")}
 }
 try{return {clip:validate(value),repaired}}catch(e){
  // Only fixed validation reasons or schema paths; never echo provider output
  // or provider error bodies, which can contain private content or credentials.
  const issues=(e as {issues?:{path?:PropertyKey[];code?:string}[]})?.issues;
  const detail=issues?.slice(0,3).map(i=>`${i.code??"invalid"}:${i.path?.map(String).join(".")??""}`).join(", ")
   ?? (e instanceof Error && /^(Invalid segment count or first board|Missing board plan|Invalid narration or drawing count|Invalid native cue, ID or drawing type|Highlight target not on current board|X out of bounds|Y out of bounds|Rectangle out of bounds|Text exceeds safe area)$/.test(e.message)?e.message:"Native validation rejected response");
  throw new ClipResponseError("InvalidNativeClip",detail);
 }
}
export type RawClipResponse={raw:string;firstTextMs:number|null;inputTokens:number|null;outputTokens:number|null;totalTokens:number|null};
export type PilotProvider={id:string;timeoutMs:number}&(
 {model:LanguageModel;request?:never}|{request:(system:string,prompt:string,signal:AbortSignal)=>Promise<RawClipResponse>;model?:never}
);
type Attempt={provider:string;ms:number;reason:string;detail?:string;status?:number};
export async function withinDeadline<T>(ms:number,run:(signal:AbortSignal)=>Promise<T>):Promise<T>{
 const controller=new AbortController();
 let timer:ReturnType<typeof setTimeout>|undefined;
 const deadline=new Promise<never>((_,reject)=>{
  timer=setTimeout(()=>{const e=new ClipResponseError("TimeoutError");reject(e);controller.abort(e)},ms);
 });
 try{return await Promise.race([deadline,Promise.resolve().then(()=>run(controller.signal))])}
 finally{clearTimeout(timer);controller.abort()}
}
function failure(e:unknown):Pick<Attempt,"reason"|"detail"|"status">{
 if(e instanceof ClipResponseError)return {reason:e.reason,...(e.detail?{detail:e.detail}:{})};
 const err=e as {name?:unknown;statusCode?:unknown};
 return {reason:typeof err?.name==="string"&&/^[a-zA-Z_][\w]{0,80}$/.test(err.name)?err.name:"ProviderError",
  ...(typeof err?.statusCode==="number"?{status:err.statusCode}:{})};
}
export async function generateNativeClip(providers:PilotProvider[],system:string,prompt:string,totalBudgetMs=75000){
 const began=performance.now(),diagnostics:Attempt[]=[];
 for(const p of providers){
  const remaining=totalBudgetMs-(performance.now()-began);
  if(remaining<1000){diagnostics.push({provider:p.id,ms:0,reason:"TotalBudgetExhausted"});continue}
  const start=performance.now();
  try{
   const data=await withinDeadline(Math.min(p.timeoutMs,remaining),async signal=>{
    if(p.request){
     const {raw,...usage}=await p.request(system+"\n"+CLIP_FORMAT,prompt,signal);
     return {...parseNativeClip(raw),...usage};
    }
    let streamError:unknown;
    const result=streamText({model:p.model,system:system+"\n"+CLIP_FORMAT,prompt,maxOutputTokens:4000,maxRetries:0,abortSignal:signal,onError:({error})=>{streamError=error}});
    let raw="",firstTextMs:number|null=null;
    for await(const part of result.textStream){
     if(firstTextMs===null&&part.trim())firstTextMs=Math.round(performance.now()-start);
     raw+=part;if(raw.length>100000)throw new ClipResponseError("ResponseTooLarge");
    }
    if(streamError)throw streamError;
    const decoded=parseNativeClip(raw),usage=await result.totalUsage;
    return {...decoded,firstTextMs,inputTokens:usage.inputTokens??null,outputTokens:usage.outputTokens??null,totalTokens:usage.totalTokens??null};
   });
   const {clip,...metrics}=data;
   return {clip,metrics:{provider:p.id,...metrics,elapsedMs:Math.round(performance.now()-began),diagnostics}};
  }catch(e){diagnostics.push({provider:p.id,ms:Math.round(performance.now()-start),...failure(e)})}
 }
 if(!diagnostics.length)throw new NoNativeProviderError("No independent AI provider configured. Use Offline preview or set a server-side API key.");
 throw new Error("All configured providers failed: "+JSON.stringify(diagnostics));
}
