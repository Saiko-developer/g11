import {describe,it,expect,vi} from "vitest";
import {geminiCandidates,requestDirectClip,nativeChalkProviders} from "./providers";
import {generateNativeClip} from "./generation";
import {fixture} from "./fixture";
import {lessons} from "./catalog";

const clip=fixture(lessons[0]);
const raw=JSON.stringify(clip);
const route={id:"openrouter/openrouter/free",model:"openrouter/free",baseURL:"https://example.invalid/api/v1",key:"test-only-key",timeoutMs:1000,freeRouter:true};
const success=()=>Response.json({choices:[{message:{content:raw},finish_reason:"stop"}],usage:{prompt_tokens:20,completion_tokens:40,total_tokens:60}});
describe("native Chalk provider availability",()=>{
 it("uses existing Gemini fallback models and honors configured preferred models",()=>{
  expect(geminiCandidates({})).toEqual(["gemini-3.8-flash","gemini-3.5-flash-lite","gemini-3.5-flash"]);
  expect(geminiCandidates({GEMINI_TEACHING_SCRIPT_MODEL:"models/gemini-4-hydrogen",GEMINI_FALLBACK_MODEL:"gemini-3.8-flash"})).toEqual(["gemini-4-hydrogen","gemini-3.8-flash","gemini-3.5-flash-lite"]);
 });
 it("builds a multi-model plan from server settings without invoking paid router models",()=>{
  try{
   for(const k of ["QWEN_API_KEY","DASHSCOPE_API_KEY","GROQ_API_KEY","GEMINI_API_KEY","OPENROUTER_API_KEY","KILO_API_KEY"])vi.stubEnv(k,"test-only-key");
   vi.stubEnv("QWEN_TEACHING_SCRIPT_MODEL","qwen-plus");
   vi.stubEnv("GROQ_TEACHING_SCRIPT_MODEL","openai/gpt-oss-120b");
   vi.stubEnv("GEMINI_TEACHING_SCRIPT_MODEL","gemini-3.5-flash");
   vi.stubEnv("GEMINI_FALLBACK_MODEL","gemini-3.5-flash");
   vi.stubEnv("OPENROUTER_TEACHING_SCRIPT_MODEL","paid/model");
   vi.stubEnv("KILO_TEACHING_SCRIPT_MODEL","kilo-auto/free");
   expect(nativeChalkProviders().map(p=>p.id)).toEqual(["qwen/qwen-plus","groq/openai/gpt-oss-120b","gemini/gemini-3.5-flash","gemini/gemini-3.8-flash","gemini/gemini-3.5-flash-lite","kilo/kilo-auto/free"]);
  }finally{vi.unstubAllEnvs()}
 });
 it("requests complete ordinary JSON and prevents paid OpenRouter routing",async()=>{
  const fetcher=vi.fn(async()=>success());
  const signal=new AbortController().signal;
  const result=await requestDirectClip(route,"rules","textbook",signal,fetcher);
  expect(result.raw).toBe(raw);expect(result.totalTokens).toBe(60);
  const args=(fetcher.mock.calls as unknown as [string,RequestInit][])[0];
  expect(args[0]).toBe("https://example.invalid/api/v1/chat/completions");
  expect(args[1].signal).toBe(signal);
  expect(JSON.parse(String(args[1].body))).toMatchObject({stream:false,provider:{max_price:{prompt:0,completion:0}}});
 });
 it("falls through HTTP 503 to another model with the unchanged validated clip",async()=>{
  const fail=vi.fn(async()=>new Response("",{status:503}));
  const pass=vi.fn(async()=>success());
  const result=await generateNativeClip([
   {id:"gemini/unavailable",timeoutMs:1000,request:(s,p,signal)=>requestDirectClip(route,s,p,signal,fail)},
   {id:"alternate",timeoutMs:1000,request:(s,p,signal)=>requestDirectClip(route,s,p,signal,pass)}
  ],"rule","lesson");
  expect(result.clip).toEqual(clip);
  expect(result.metrics.provider).toBe("alternate");
  expect(result.metrics.diagnostics[0]).toMatchObject({provider:"gemini/unavailable",status:503,reason:"ProviderHTTPError"});
 });
 it("rejects truncated model output, rather than treating it as a successful live lesson",async()=>{
  const fetcher=vi.fn(async()=>Response.json({choices:[{message:{content:raw},finish_reason:"length"}]}));
  await expect(requestDirectClip(route,"rules","lesson",new AbortController().signal,fetcher)).rejects.toMatchObject({name:"IncompleteResponse"});
 });
});
it("uses JSON object mode for compatible direct models and falls back on explicit HTTP rejection",async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(new Response("unsupported format",{status:400})).mockResolvedValueOnce(success());
 const result=await requestDirectClip({...route,jsonMode:true},"rules","textbook",new AbortController().signal,fetcher);
 expect(result.raw).toBe(raw);
 expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({response_format:{type:"json_object"}});
 expect(JSON.parse(fetcher.mock.calls[1][1].body)).not.toHaveProperty("response_format");
});
it("gives Flash Lite first chance when the configured preferred model is 3.8 Flash",()=>{
 try{
  vi.stubEnv("GEMINI_API_KEY","test-key");
  vi.stubEnv("GEMINI_TEACHING_SCRIPT_MODEL","gemini-3.8-flash");
  vi.stubEnv("GEMINI_FALLBACK_MODEL","gemini-3.5-flash");
  expect(nativeChalkProviders().filter(p=>p.id.startsWith("gemini/")).map(p=>p.id)).toEqual([
   "gemini/gemini-3.5-flash-lite","gemini/gemini-3.8-flash","gemini/gemini-3.5-flash"
  ]);
 }finally{vi.unstubAllEnvs()}
});
