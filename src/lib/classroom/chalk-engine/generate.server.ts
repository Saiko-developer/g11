import { generateText } from "ai";
import { getDirectGeminiChatModel } from "@/lib/ai-gateway.server";
import { untrusted } from "@/lib/api-guard.server";
import { chalkDirectorPrompt, type ChalkLessonContext } from "./director";
import { chalkCueCatalog, repairChalkResponse, ChalkResponseError } from "./response";
import type { GeneratedPages } from "./validated";

export type ChalkAttempt = {
  provider: "Qwen" | "OpenRouter" | "Kilo" | "Gemini";
  model: string;
  actualModel?: string;
  outcome: "skipped" | "failed" | "success";
  durationMs: number;
  reason: string;
  statusCode?: number;
};

type Route={provider:ChalkAttempt["provider"];model:string;key?:string;base?:string;blocked?:boolean};
const freeRouter=(id:string)=>id==="openrouter/free"||/^[\w.-]+\/[\w.:-]+:free$/.test(id);
const safeModel=(value:unknown)=>typeof value==="string"&&/^[\w./:-]{1,120}$/.test(value)?value:undefined;
const routeModel=(...values:(string|undefined)[])=>values.find(v=>v?.trim())!.trim();
function routes():Route[]{
  const env=process.env;
  const router=routeModel(env.OPENROUTER_WHITEBOARD_MODEL,env.OPENROUTER_TEACHING_SCRIPT_MODEL,"openrouter/free");
  const kilo=routeModel(env.KILO_WHITEBOARD_MODEL,env.KILO_TEACHING_SCRIPT_MODEL,"kilo-auto/free");
  return [
    {provider:"Qwen",model:routeModel(env.QWEN_WHITEBOARD_MODEL,env.QWEN_TEACHING_SCRIPT_MODEL,env.QWEN_MODEL,"qwen-plus"),key:env.QWEN_API_KEY?.trim()||env.DASHSCOPE_API_KEY?.trim(),base:env.QWEN_BASE_URL?.trim()||"https://dashscope-intl.aliyuncs.com/compatible-mode/v1"},
    {provider:"OpenRouter",model:router,key:env.OPENROUTER_API_KEY?.trim(),base:"https://openrouter.ai/api/v1",blocked:!freeRouter(router)},
    {provider:"Kilo",model:kilo,key:env.KILO_API_KEY?.trim(),base:"https://ai-gateway.kilo.ai/api/v1",blocked:kilo!=="kilo-auto/free"&&(!freeRouter(kilo)||kilo==="openrouter/free")},
    {provider:"Gemini",model:routeModel(env.GEMINI_WHITEBOARD_MODEL,env.GEMINI_TEACHING_SCRIPT_MODEL,env.GEMINI_FALLBACK_MODEL,"gemini-4-hydrogen"),key:env.GEMINI_API_KEY?.trim()},
  ];
}

export class ChalkGenerationError extends Error{
  constructor(public readonly status:number){super("Drawing generation failed. Review the provider results below.");this.name="ChalkGenerationError";}
}
function failureReason(error:unknown,timedOut:boolean):{reason:string;statusCode?:number}{
  if(timedOut)return {reason:"Request timed out",statusCode:408};
  if(error instanceof ChalkResponseError)return {reason:error.reason,statusCode:422};
  const status=(error as {statusCode?:unknown}|null)?.statusCode;
  if(typeof status==="number"){
    const reasons:Record<number,string>={400:"Provider rejected request",401:"API key rejected",402:"Billing required",403:"Model or API key access denied",404:"Model unavailable",408:"Provider timed out",413:"Input or token limit exceeded",429:"Rate limit or quota reached",500:"Provider server error",502:"Provider gateway error",503:"Provider overloaded",504:"Provider gateway timed out"};
    return {reason:reasons[status]??"Provider HTTP error",statusCode:status};
  }
  return {reason:"Provider connection or response failed"};
}

async function ask(route:Route,system:string,prompt:string,signal:AbortSignal,actual:(model:unknown)=>void){
  if(route.provider==="Gemini"){
    const model=getDirectGeminiChatModel(route.model);
    if(!model)throw Object.assign(Error("Missing key"),{statusCode:401});
    // Plain JSON text avoids the provider's strict schema/union limitations.
    const result=await generateText({model,system,prompt,abortSignal:signal,maxRetries:0,maxOutputTokens:6000});
    actual(result.response?.modelId);
    if(result.finishReason!=="stop")throw new ChalkResponseError(result.finishReason==="length"?"Output token limit reached":"Incomplete model output");
    return result.text;
  }
  const response=await fetch(route.base!.replace(/\/$/,"")+"/chat/completions",{
    method:"POST",signal,headers:{Authorization:"Bearer "+route.key,"Content-Type":"application/json"},
    body:JSON.stringify({
      model:route.model,messages:[{role:"system",content:system},{role:"user",content:prompt}],max_tokens:6000,stream:false,
      ...(route.provider==="OpenRouter"?{provider:{max_price:{prompt:0,completion:0}}}:{}),
    }),
  });
  if(!response.ok)throw Object.assign(Error("Provider request failed"),{statusCode:response.status});
  const data=await response.json();
  actual(data.model);
  const choice=data.choices?.[0];
  if(choice?.finish_reason!=="stop"||typeof choice.message?.content!=="string")
    throw new ChalkResponseError(choice?.finish_reason==="length"?"Output token limit reached":"Incomplete or missing model output");
  return choice.message.content as string;
}

/** One bounded request per configured provider. Never retry provider writes,
 * never use Lovable, and never store or return raw provider errors. */
export async function generateChalkPages(narration:string,section:string,signal:AbortSignal,context?:ChalkLessonContext,onAttempt?:(attempt:ChalkAttempt)=>void):Promise<GeneratedPages>{
  signal.throwIfAborted();
  const catalog=chalkCueCatalog(narration);
  const system=chalkDirectorPrompt(section);
  const prompt=untrusted("approved_narration",narration,30000)+"\n"+untrusted("cue_catalog",catalog.map(({id,phrase})=>({id,phrase})),14000)+"\n"+untrusted("lesson_context",{section,...context},7000);
  const attempts:ChalkAttempt[]=[];
  const emit=(attempt:ChalkAttempt)=>{attempts.push(attempt);onAttempt?.(attempt);};
  const deadline=Date.now()+85000;
  for(const route of routes()){
    signal.throwIfAborted();
    const base={provider:route.provider,model:safeModel(route.model)??"Invalid model configuration"};
    if(!route.key||route.blocked||!safeModel(route.model)){
      emit({...base,outcome:"skipped",durationMs:0,reason:!route.key?"API key not configured":route.blocked?"Non-free router model blocked":"Invalid model configuration"});continue;
    }
    const remaining=deadline-Date.now();
    if(remaining<=0){emit({...base,outcome:"skipped",durationMs:0,reason:"Overall generation deadline reached"});continue;}
    const started=Date.now(), timeout=AbortSignal.timeout(Math.min(remaining,route.provider==="Qwen"?30000:route.provider==="Kilo"?18000:25000));
    let actualModel:string|undefined;
    try{
      const content=await ask(route,system,prompt,AbortSignal.any([signal,timeout]),value=>{actualModel=safeModel(value);});
      signal.throwIfAborted();
      const result=repairChalkResponse(content,narration,catalog);
      emit({...base,actualModel,outcome:"success",durationMs:Date.now()-started,reason:result.repaired?"Validated after safe local repair":"Validated drawing"});
      return result.pages;
    }catch(error){
      signal.throwIfAborted();
      emit({...base,actualModel,outcome:"failed",durationMs:Date.now()-started,...failureReason(error,timeout.aborted)});
    }
  }
  const failed=attempts.filter(a=>a.outcome==="failed");
  const status=!failed.length?424:failed.every(a=>a.statusCode===429)?429:failed.every(a=>a.statusCode===408)?408:failed.every(a=>[401,403,404,402].includes(a.statusCode??0))?424:422;
  throw new ChalkGenerationError(status);
}
