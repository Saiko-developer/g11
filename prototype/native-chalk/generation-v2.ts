import { ClipResponseError, NoNativeProviderError, rawRequest, withinDeadline, type PilotProvider } from "./generation";
import { parseV2Segment, V2_FORMAT, type Stage } from "./segment-v2";

type Attempt={provider:string;ms:number;reason:string;detail?:string;status?:number;retryAfterMs?:number};
type Health={until:number;averageMs?:number;lastSuccess?:number;lastBudgetMs?:number;failed?:boolean};
const health=new Map<string,Health>();
const MAX_BUDGET=68000;
const MIN_SLOT=6500;
export class SegmentGenerationError extends NoNativeProviderError {
 constructor(public readonly attempts:Attempt[]){super(attempts.length?"All available providers failed: "+JSON.stringify(attempts):"No independent AI provider configured.");this.name="SegmentGenerationError"}
}
function retryMs(value:unknown):number|undefined{
 if(typeof value!=="string"||!value.trim())return;
 const seconds=Number(value);
 const ms=Number.isFinite(seconds)?seconds*1000:Date.parse(value)-Date.now();
 if(Number.isFinite(ms)&&ms>=0)return Math.min(120000,Math.max(1000,ms));
}
function failure(error:unknown):Omit<Attempt,"provider"|"ms">{
 if(error instanceof ClipResponseError)return {reason:error.reason,...(error.detail?{detail:error.detail}:{})};
 const e=error as {name?:unknown;statusCode?:unknown;retryAfter?:unknown;responseHeaders?:Record<string,string>};
 const status=typeof e?.statusCode==="number"?e.statusCode:undefined;
 const retryAfterMs=retryMs(e?.retryAfter??e?.responseHeaders?.["retry-after"]);
 return {reason:typeof e?.name==="string"&&/^[a-zA-Z_][\w]{0,80}$/.test(e.name)?e.name:"ProviderError",...(status!==undefined?{status}:{}),...(retryAfterMs!==undefined?{retryAfterMs}:{})};
}
function settle(id:string,attempt:Attempt,budget:number,success=false){
 const old=health.get(id)??{until:0};
 if(success){health.set(id,{until:0,averageMs:old.averageMs===undefined?attempt.ms:Math.round(old.averageMs*.6+attempt.ms*.4),lastSuccess:Date.now(),lastBudgetMs:budget,failed:false});return}
 // Never immediately resubmit a rate-limited or timed-out model. Scope to
 // the configured provider/model; unrelated models remain eligible.
 const ms=attempt.status===429?(attempt.retryAfterMs??45000):attempt.status===503||attempt.reason==="TimeoutError"?20000:attempt.reason==="InvalidNativeClip"||attempt.reason==="InvalidJSON"||attempt.reason==="IncompleteTeaching"?8000:5000;
 health.set(id,{...old,until:Date.now()+ms,lastBudgetMs:budget,failed:true});
 if(health.size>80)health.delete(health.keys().next().value!);
}
export function resetV2ProviderHealth(){health.clear()}
export function adaptiveBudget(provider:PilotProvider,remaining:number,otherCount:number,averageMs?:number){
 // Reserve a useful time slice for every remaining candidate. A healthy
 // provider gets its recent latency plus headroom, subject to a hard cap.
 const desired=averageMs===undefined?Math.max(15000,provider.timeoutMs):Math.max(12000,averageMs*2+3000);
 const reserve=Math.min(otherCount*(MIN_SLOT+250),Math.max(0,remaining-MIN_SLOT));
 return Math.max(0,Math.min(30000,Math.max(12000,desired),remaining-reserve));
}
export async function generateV2Segment(providers:PilotProvider[],system:string,prompt:string,stage:Stage,index:number,options:{budgetMs?:number;minBurmese?:number}={}){
 const began=performance.now(),attempts:Attempt[]=[];
 const deadline=options.budgetMs??MAX_BUDGET;
 const now=Date.now();
 const active=providers.filter(p=>{
  const until=health.get(p.id)?.until??0;
  if(until>now){attempts.push({provider:p.id,ms:0,reason:"ProviderCooldown",retryAfterMs:until-now});return false}
  return true;
 }).sort((a,b)=>{
  const x=health.get(a.id),y=health.get(b.id);
  const successful=(h?:Health)=>h&&!h.failed?(h.lastSuccess??0):0;
  const successOrder=successful(y)-successful(x);
  if(successOrder)return successOrder;
  // On a retry, a provider that was previously starved of time gets a
  // better slot instead of always being last in the configured order.
  return (x?.lastBudgetMs??0)-(y?.lastBudgetMs??0);
 });
 for(const [i,p] of active.entries()){
  const remaining=deadline-(performance.now()-began);
  const budget=adaptiveBudget(p,remaining,active.length-i-1,health.get(p.id)?.averageMs);
  if(budget<1000){attempts.push({provider:p.id,ms:0,reason:"TotalBudgetExhausted"});continue}
  const start=performance.now();
  try{
   const generated=await withinDeadline(budget,async signal=>{
    const base=system+"\n"+V2_FORMAT+(options.minBurmese!==undefined?"\nFor this private follow-up, at least "+options.minBurmese+" Burmese characters is sufficient.":"");
    const first=await rawRequest(p,base,prompt,signal,start,2200,true);
    try{
     const {raw,...usage}=first;
     return {...parseV2Segment(raw,stage,index,options.minBurmese),...usage,regenerated:false};
    }catch(e){
     // Retry only validly returned malformed/invalid content once, within
     // the same provider slot. Never retry rate limits, timeouts or truncated
     // completions. The corrective prompt includes no rejected model output.
     if(!(e instanceof ClipResponseError)||!["InvalidJSON","InvalidNativeClip","IncompleteTeaching"].includes(e.reason)||budget-(performance.now()-start)<5000)throw e;
     attempts.push({provider:p.id,ms:Math.round(performance.now()-start),...failure(e)});
     const second=await rawRequest(p,base+"\nCorrection: "+(e.detail??e.reason)+". Return the single required step, simple complete beats, with no extra keys. Preserve the lesson content.",prompt,signal,start,2200,true);
     const {raw,...usage}=second;
     const sum=(a:number|null,b:number|null)=>a===null||b===null?null:a+b;
     return {...parseV2Segment(raw,stage,index,options.minBurmese),...usage,firstTextMs:first.firstTextMs??second.firstTextMs,inputTokens:sum(first.inputTokens,second.inputTokens),outputTokens:sum(first.outputTokens,second.outputTokens),totalTokens:sum(first.totalTokens,second.totalTokens),regenerated:true};
    }
   });
   const ms=Math.round(performance.now()-start);
   settle(p.id,{provider:p.id,ms,reason:"success"},budget,true);
   const {segment,...metrics}=generated;
   return {segment,metrics:{provider:p.id,...metrics,elapsedMs:Math.round(performance.now()-began),diagnostics:attempts}};
  }catch(e){
   const attempt={provider:p.id,ms:Math.round(performance.now()-start),...failure(e)};
   attempts.push(attempt);settle(p.id,attempt,budget);
  }
 }
 throw new SegmentGenerationError(attempts);
}
export type GeneratedSegment=Awaited<ReturnType<typeof generateV2Segment>>;
