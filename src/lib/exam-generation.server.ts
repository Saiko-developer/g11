import {generateText} from "ai";
import {getDirectGeminiChatModel} from "./ai-gateway.server";
import {parseJson} from "./ai-json.server";
import {freeProviders,freeCompletion,safeProviderError} from "./past-papers/free-providers.server";
import type {MockExamPaper} from "./mockExam";
type Options={system:string;prompt:string;maxOutputTokens?:number};
type Result={paper:MockExamPaper;provider:string;model:string};
/** Grade 12 only. Validate before accepting any provider's result; quota recording stays outside this loop. */
export async function generateExamWithFallback(options:Options,validate:(p:MockExamPaper)=>MockExamPaper):Promise<Result>{
 const failures:string[]=[];
 const system=options.system+"\nReturn raw JSON only.";
 for(const provider of [freeProviders[1],freeProviders[0]]){
  try{
   const r=await freeCompletion(provider,system,options.prompt);
   const paper=validate(parseJson<MockExamPaper>(r.text));
   return {paper,provider:provider.name,model:r.model};
  }catch(e){failures.push(provider.name+": "+safeProviderError(e));}
 }
 try{
  const model=getDirectGeminiChatModel(process.env.EXAM_GEMINI_MODEL?.trim()||undefined);
  if(!model)throw Error("Missing GEMINI_API_KEY");
  const r=await generateText({model,system,prompt:options.prompt,maxOutputTokens:options.maxOutputTokens??8000,maxRetries:0,abortSignal:AbortSignal.timeout(90000)});
  if(r.finishReason!=="stop")throw Error("Incomplete response");
  return {paper:validate(parseJson<MockExamPaper>(r.text)),provider:"Gemini",model:model.modelId};
 }catch(e){failures.push("Gemini: "+safeProviderError(e));}
 console.warn("[grade12-exam] all providers failed",failures);
 throw Error("Exam generation failed. "+failures.join(" | "));
}
