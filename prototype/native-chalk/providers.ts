import { independentTeachingProvider } from "../../src/lib/classroom/independent-provider.server";
import { getDirectGeminiChatModel } from "../../src/lib/ai-gateway.server";
import type { PilotProvider, RawClipResponse } from "./generation";

type DirectRoute = { id:string; model:string; baseURL:string; key:string; timeoutMs:number; freeRouter?:boolean; jsonMode?:boolean };
/** Same independent chat completion protocol used by Teacher Setup. No streaming
 * requirement: the pilot publishes only fully validated clips anyway. */
export async function requestDirectClip(route:DirectRoute,system:string,prompt:string,signal:AbortSignal,fetcher=fetch,maxTokens=6500):Promise<RawClipResponse>{
 const send=(jsonMode:boolean)=>fetcher(route.baseURL.replace(/\/$/,"")+"/chat/completions",{
  method:"POST",signal,headers:{Authorization:"Bearer "+route.key,"Content-Type":"application/json"},
  body:JSON.stringify({model:route.model,messages:[{role:"system",content:system},{role:"user",content:prompt}],max_tokens:maxTokens,stream:false,
   ...(jsonMode?{response_format:{type:"json_object"}}:{}),
   ...(route.freeRouter?{provider:{max_price:{prompt:0,completion:0}}}:{})})
 });
 let response=await send(!!route.jsonMode);
 // Some configured models do not support JSON-object mode. A rejected
 // request has no usable completion; try the portable protocol once.
 if(route.jsonMode&&(response.status===400||response.status===422)&&!signal.aborted){
  await response.body?.cancel().catch(()=>{});
  response=await send(false);
 }
 if(!response.ok){const retryAfter=response.headers.get("retry-after");await response.body?.cancel().catch(()=>{});throw Object.assign(new Error("Provider request failed"),{name:"ProviderHTTPError",statusCode:response.status,retryAfter});}
 const data=await response.json();
 const choice=data?.choices?.[0];
 if(typeof choice?.message?.content!=="string"||!choice.message.content.trim())throw Object.assign(new Error("No provider content"),{name:"EmptyResponse"});
 if(choice.finish_reason==="length"||choice.finish_reason==="content_filter")throw Object.assign(new Error("Incomplete provider clip"),{name:"IncompleteResponse"});
 const count=(n:unknown)=>typeof n==="number"&&Number.isFinite(n)&&n>=0?n:null;
 return {raw:choice.message.content,firstTextMs:null,inputTokens:count(data.usage?.prompt_tokens),outputTokens:count(data.usage?.completion_tokens),totalTokens:count(data.usage?.total_tokens)};
}
/** Existing Academy model settings first; use the existing Flash alternatives
 * rather than inventing a new model ID. Deduplicate repeated configurations. */
export function geminiCandidates(env:NodeJS.ProcessEnv=process.env){
 return [...new Set([
  env.GEMINI_TEACHING_SCRIPT_MODEL?.trim()||env.GEMINI_WHITEBOARD_MODEL?.trim()||env.GEMINI_FALLBACK_MODEL?.trim()||"gemini-3.8-flash",
  "gemini-3.8-flash","gemini-3.5-flash-lite",
  env.GEMINI_FALLBACK_MODEL?.trim()||"gemini-3.5-flash",
 ].map(id=>id.replace(/^models\//,"")))];
}
export function nativeChalkProviders():PilotProvider[]{
 const direct=(route:DirectRoute):PilotProvider=>({id:route.id,timeoutMs:route.timeoutMs,request:(system,prompt,signal,options)=>requestDirectClip({...route,jsonMode:route.jsonMode||options?.jsonOutput},system,prompt,signal,fetch,options?.maxTokens)});
 const independent=(p:"qwen"|"openrouter"|"kilo",timeoutMs:number):PilotProvider[]=>{
  const c=independentTeachingProvider(p,"teaching");
  return c.key&&!c.blocked?[direct({id:p+"/"+c.model,model:c.model,baseURL:c.baseURL,key:c.key,timeoutMs,freeRouter:p==="openrouter"})]:[];
 };
 const groqKey=process.env.GROQ_API_KEY?.trim();
 const groqModel=process.env.GROQ_TEACHING_SCRIPT_MODEL?.trim()||process.env.GROQ_WHITEBOARD_MODEL?.trim()||"openai/gpt-oss-120b";
 const candidates=geminiCandidates();
 // The 3.8 default has repeatedly timed out in the pilot. Prefer the faster
 // Flash Lite candidate when 3.8 is first, retaining 3.8 as a fallback and
 // respecting other explicitly configured preferred models.
 const ordered=candidates[0]==="gemini-3.8-flash"
  ? ["gemini-3.5-flash-lite",...candidates.filter(id=>id!=="gemini-3.5-flash-lite")]
  : candidates;
 const gemini=ordered.flatMap((id,index)=>{
  const model=getDirectGeminiChatModel(id);
  return model?[{id:"gemini/"+model.modelId,model,timeoutMs:index===0?18000:15000}]:[];
 });
 // Keep total latency bounded in generation.ts. The free routers get their
 // remaining budget only when independent direct models fail.
 return [...independent("qwen",20000),
  ...(groqKey?[direct({id:"groq/"+groqModel,model:groqModel,baseURL:"https://api.groq.com/openai/v1",key:groqKey,timeoutMs:18000,jsonMode:true})]:[]),
  ...gemini,...independent("openrouter",25000),...independent("kilo",18000)];
}

/** Read-only compatibility with the prior pilot's provider-keyed cache. */
export function previousNativeChalkProviderIds(){
 const ids=(p:"qwen"|"openrouter"|"kilo")=>{const c=independentTeachingProvider(p,"teaching");return c.key&&!c.blocked?[p+"/"+c.model]:[]};
 const gemini=getDirectGeminiChatModel();
 return [...ids("qwen"),...(gemini?["gemini/"+gemini.modelId]:[]),...ids("openrouter"),...ids("kilo")];
}
