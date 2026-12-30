// Provider transport for the native Chalk clip. Keep the renderer and strict
// contract unchanged; don't send a giant discriminated-union response schema
// to routers which may silently ignore or reject JSON-schema output mode.
import { streamText, Output, type LanguageModel } from "ai";
import { validate } from "./contract";
import { repairNativeMetadata, type VisualRepairs } from "./repair";
import type { Clip } from "./schema";
import { compileBeats } from "./beats";

export const LEGACY_CLIP_FORMAT = `Return exactly ONE JSON object (no markdown, no prose).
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

// A beat is an explicit link between spoken words and accompanying drawing
// actions. Compile it to the same native Chalk renderer contract on the server.
export const PREVIOUS_CLIP_FORMAT = `Return exactly one complete JSON object, no prose or markdown.
Root: title, reply, segments (3–5 short, complete teaching segments).
Segment: newBoard (true for first, false thereafter), boardTitle and boardPlan for first only, beats (2–4).
Each beat has speech (one short natural Burmese-English teaching phrase or sentence) and elements (0–3 drawings). Arrange beats in spoken order; each segment has 1–5 drawings total. Speak naturally in Burmese, read original English examples continuously, and explain the reasoning. Keep the opening segment short (80–160 spoken characters) for fast audio startup. Max 360 spoken characters across each segment; use additional segments rather than truncating ideas.
A beat's drawings start when that beat is spoken. No repeated cue strings and no separate narration field: the server builds narration and cues from speech. Keep complete teaching content in speech, even when elements is empty. Never repeat identical beats.
Drawings: type, id (unique string), optional color ink/blue/red/green/orange/purple. No cue field.
text: x,y,text, optional size sm/md/lg/xl, align start/middle/end.
line/arrow/brace/curve: x1,y1,x2,y2, optional label. rect: x,y,w,h, optional label.
highlight: target (earlier element ID on this board), style underline/box/circle.
Coordinates x 40–960, y 40–570; use short text and nonoverlapping positions.
Shape only (not lesson content): {"title":"Example","reply":"Ready","segments":[{"newBoard":true,"boardTitle":"Example","boardPlan":"Title at top","beats":[{"speech":"ဒီမှာ Example ကို ကြည့်ပါ။","elements":[{"type":"text","id":"t1","x":70,"y":100,"text":"Example","size":"md"}]},{"speech":"အဓိပ္ပာယ်ကို စဉ်းစားပါ။","elements":[]}]}]}
Use the actual selected textbook source, not this sample. Close every array and object; do not truncate.`;

export const CLIP_FORMAT = PREVIOUS_CLIP_FORMAT
 .replace("3–5 short, complete teaching segments", "4–6 complete teaching segments for a full lesson; 2–4 for a follow-up")
 .replace("newBoard (true for first, false thereafter), boardTitle and boardPlan for first only", "newBoard (true for first; true later only for a meaningful new concept), boardTitle and boardPlan whenever newBoard is true")
 .replace("each segment has 1–5 drawings total", "each segment has 0–5 drawings total, at least one on every new board")
 .replace("Max 360 spoken characters across each segment", "Max 360 spoken characters across each segment; use the available segments to explain all the required textbook examples, not just one");

export class NoNativeProviderError extends Error {}
export class ClipResponseError extends Error {
 constructor(public readonly reason:string, public readonly detail?:string){super(reason);this.name="ClipResponseError";}
}

// Fix trailing separators and literal JSON control characters in strings. Never invent missing content,
// repair cue meaning, accept truncated JSON, or turn arbitrary text into a lesson.
function removeTrailingCommas(text:string){
 let result="", quoted=false, escaped=false;
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(quoted){
   if(!escaped&&ch.charCodeAt(0)<32){result+=JSON.stringify(ch).slice(1,-1);continue}
   result+=ch;if(escaped)escaped=false;else if(ch==="\\")escaped=true;else if(ch==='"')quoted=false;continue
  }
  if(ch==='"'){quoted=true;result+=ch;continue}
  if(ch==="," && /^\s*[}\]]/.test(text.slice(i+1)))continue;
  result+=ch;
 }
 return result;
}
export function parseJsonEnvelope(raw:string):{value:unknown;repaired:boolean}{
 let text=raw.trim().replace(/^\uFEFF/,""),repaired=false;
 // Some reasoning models place a closed thinking block before the JSON.
 // Never inspect or retain its contents, and never accept an unclosed block.
 const thinking=/^<think>[\s\S]*?<\/think>\s*/i.exec(text);
 if(thinking){text=text.slice(thinking[0].length).trim();repaired=true}
 const fence=/^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
 if(fence){text=fence[1].trim();repaired=true}
 if(!text)throw new ClipResponseError("EmptyResponse");
 if(text.length>100000)throw new ClipResponseError("ResponseTooLarge");
 let value:unknown;
 try{value=JSON.parse(text)}catch{
  const fixed=removeTrailingCommas(text);
  try{value=JSON.parse(fixed);repaired=true}catch{throw new ClipResponseError("InvalidJSON")}
 }
 return {value,repaired};
}
export function parseNativeClip(raw:string):{clip:Clip;repaired:boolean;beatCompiled?:boolean;visualRepairs?:VisualRepairs}{
 let {value,repaired}=parseJsonEnvelope(raw);
 let beatCompiled=false;
 try{
  const compiled=compileBeats(value);
  if(compiled){value=compiled;beatCompiled=true}
 }catch{throw new ClipResponseError("InvalidNativeClip","Invalid beat structure or ambiguous speech")}
 try{return {clip:validate(value),repaired,...(beatCompiled?{beatCompiled:true}:{})}}catch(original){
  let e=original;
  try{const repairedVisual=repairNativeMetadata(value);return {clip:validate(repairedVisual.value),repaired:true,...(beatCompiled?{beatCompiled:true}:{}),visualRepairs:repairedVisual.repairs}}catch(rejected){e=rejected}
  // Only fixed validation reasons or schema paths; never echo provider output
  // or provider error bodies, which can contain private content or credentials.
  const issues=(e as {issues?:{path?:PropertyKey[];code?:string}[]})?.issues;
  const detail=issues?.slice(0,3).map(i=>`${i.code??"invalid"}:${i.path?.map(String).join(".")??""}`).join(", ")
   ?? (e instanceof Error && /^(Invalid segment count or first board|Missing board plan|Invalid narration or drawing count|Invalid native cue, ID or drawing type|Highlight target not on current board|X out of bounds|Y out of bounds|Rectangle out of bounds|Text exceeds safe area|(?:Cue not found|Cue out of order|Missing or duplicate ID|Unsupported drawing type): segments\.\d+\.elements\.\d+)$/.test(e.message)?e.message:"Native validation rejected response");
  throw new ClipResponseError("InvalidNativeClip",detail);
 }
}
export type RawClipResponse={raw:string;firstTextMs:number|null;inputTokens:number|null;outputTokens:number|null;totalTokens:number|null};
export type PilotProvider={id:string;timeoutMs:number}&(
 {model:LanguageModel;request?:never}|{request:(system:string,prompt:string,signal:AbortSignal,options?:{maxTokens:number;jsonOutput?:boolean})=>Promise<RawClipResponse>;model?:never}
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
const METADATA_REMINDER="Use beats with speech and elements. Every drawing requires a unique id and valid geometry. The server creates cues; no need to copy narration. For highlight target use an earlier element ID on the current board. Never use a separate underline type.";
export async function rawRequest(p:PilotProvider,system:string,prompt:string,signal:AbortSignal,start:number,maxTokens=6500,jsonOutput=false):Promise<RawClipResponse>{
 if(p.request)return p.request(system,prompt,signal,{maxTokens,jsonOutput});
 let streamError:unknown;
 const result=streamText({model:p.model,system,prompt,maxOutputTokens:maxTokens,maxRetries:0,abortSignal:signal,...(jsonOutput?{output:Output.json()}:{}),onError:({error})=>{streamError=error}});
 let raw="",firstTextMs:number|null=null;
 for await(const part of result.textStream){
  if(firstTextMs===null&&part.trim())firstTextMs=Math.round(performance.now()-start);
  raw+=part;if(raw.length>100000)throw new ClipResponseError("ResponseTooLarge");
 }
 if(streamError)throw streamError;
 if(jsonOutput&&["length","content-filter"].includes(await result.finishReason))throw Object.assign(new Error("Incomplete provider clip"),{name:"IncompleteResponse"});
 const usage=await result.totalUsage;
 return {raw,firstTextMs,inputTokens:usage.inputTokens??null,outputTokens:usage.outputTokens??null,totalTokens:usage.totalTokens??null};
}
const addUsage=(a:number|null,b:number|null)=>a===null||b===null?null:a+b;
export async function generateNativeClip(providers:PilotProvider[],system:string,prompt:string,totalBudgetMs=75000,review?:(clip:Clip)=>void){
 const began=performance.now(),diagnostics:Attempt[]=[];
 for(const p of providers){
  const remaining=totalBudgetMs-(performance.now()-began);
  if(remaining<1000){diagnostics.push({provider:p.id,ms:0,reason:"TotalBudgetExhausted"});continue}
  const start=performance.now(),budget=Math.min(p.timeoutMs,remaining);
  try{
   const data=await withinDeadline(budget,async signal=>{
    const base=system+"\n"+CLIP_FORMAT+"\n"+METADATA_REMINDER;
    const first=await rawRequest(p,base,prompt,signal,start);
    try{const {raw,...usage}=first;const decoded=parseNativeClip(raw);review?.(decoded.clip);return {...decoded,...usage,regenerated:false}}catch(e){
     // Retry only malformed JSON or a returned but structurally invalid clip.
     // Never replay rate limits or timeouts. Use original textbook scope,
     // not the untrusted rejected provider response, and keep the same deadline.
     if(!(e instanceof ClipResponseError)||!["InvalidNativeClip","InvalidJSON","IncompleteTeaching"].includes(e.reason)||budget-(performance.now()-start)<1500)throw e;
     diagnostics.push({provider:p.id,ms:Math.round(performance.now()-start),...failure(e)});
     const second=await rawRequest(p,base+"\nPrevious attempt failed JSON or native validation: "+(e.detail??e.reason)+". Regenerate a complete lesson that preserves the required teaching depth. Simplify geometry to at most three clearly anchored elements per segment, not the spoken explanation. Use beats, each with speech and elements. Verify every field and close the JSON object.",prompt,signal,start);
     const decoded=parseNativeClip(second.raw);review?.(decoded.clip);
     return {...decoded,regenerated:true,firstTextMs:first.firstTextMs??second.firstTextMs,inputTokens:addUsage(first.inputTokens,second.inputTokens),outputTokens:addUsage(first.outputTokens,second.outputTokens),totalTokens:addUsage(first.totalTokens,second.totalTokens)};
    }
   });
   const {clip,...metrics}=data;
   return {clip,metrics:{provider:p.id,...metrics,elapsedMs:Math.round(performance.now()-began),diagnostics}};
  }catch(e){diagnostics.push({provider:p.id,ms:Math.round(performance.now()-start),...failure(e)})}
 }
 if(!diagnostics.length)throw new NoNativeProviderError("No independent AI provider configured. Use Offline preview or set a server-side API key.");
 throw new NoNativeProviderError("All configured providers failed: "+JSON.stringify(diagnostics));
}
