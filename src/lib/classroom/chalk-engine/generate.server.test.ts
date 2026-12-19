import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {generateChalkPages, type ChalkAttempt} from "./generate.server";
import {chalkCueCatalog,repairChalkResponse} from "./response";
import {chalkQualityIssues} from "./director";
import {grade12Unit1Lessons} from "@/data/classroom/grade12-unit1";
const {geminiGenerate,geminiModel}=vi.hoisted(()=>({geminiGenerate:vi.fn(),geminiModel:vi.fn()}));
vi.mock("ai",async(importOriginal)=>({...await importOriginal<typeof import("ai")>(),generateText:geminiGenerate}));
vi.mock("@/lib/ai-gateway.server",()=>({getDirectGeminiChatModel:geminiModel}));
import {cueFraction} from "../chalk-timeline";

const narration=grade12Unit1Lessons.grammar.existingAudio![0].text;
const cues=chalkCueCatalog(narration);
const reply=()=>({pages:[{title:"Modal auxiliaries",anchor:"START",elements:[
  {id:"a",cue:cues[0].id,type:"text",x:100,y:120,text:"Modal auxiliaries",size:"lg"},
  {id:"b",cue:cues[Math.min(4,cues.length-1)].id,type:"text",x:100,y:240,text:"Meaning and use",color:"green"},
  {id:"c",cue:cues[Math.min(4,cues.length-1)].id,type:"arrow",x1:110,y1:150,x2:110,y2:200},
]}]});
const completion=(content:string,model="provider/model",finish_reason="stop")=>new Response(JSON.stringify({model,choices:[{finish_reason,message:{content}}]}),{status:200});
const configKeys=["QWEN_API_KEY","DASHSCOPE_API_KEY","QWEN_WHITEBOARD_MODEL","QWEN_TEACHING_SCRIPT_MODEL","QWEN_MODEL","QWEN_BASE_URL","OPENROUTER_API_KEY","OPENROUTER_WHITEBOARD_MODEL","OPENROUTER_TEACHING_SCRIPT_MODEL","KILO_API_KEY","KILO_WHITEBOARD_MODEL","KILO_TEACHING_SCRIPT_MODEL","GEMINI_API_KEY","GEMINI_WHITEBOARD_MODEL","GEMINI_TEACHING_SCRIPT_MODEL","GEMINI_FALLBACK_MODEL"];
beforeEach(()=>{vi.clearAllMocks();for(const key of configKeys)vi.stubEnv(key,"");});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe("Chalk response repair on real bundled Grade 12 Unit 1 Grammar narration",()=>{
  it("builds a bounded, unique, increasing bilingual cue catalog",()=>{
    expect(narration.length).toBeGreaterThan(120);
    expect(cues.length).toBeGreaterThan(5);
    expect(cues.length).toBeLessThanOrEqual(30);
    expect(cues.every(c=>cueFraction(narration,c.phrase)===c.fraction)).toBe(true);
    expect(cues.every((c,i)=>i===0||c.fraction>cues[i-1].fraction)).toBe(true);
  });
  it("resolves cue IDs, sorts reversed elements, repairs numeric strings, removes optional nulls and strips fences",()=>{
    const value=reply();const page=value.pages[0];page.elements.reverse();
    Object.assign(page.elements[2],{x:"100",color:null});
    const result=repairChalkResponse("\x60\x60\x60json\n"+JSON.stringify(value)+"\n\x60\x60\x60",narration,cues);
    expect(result.repaired).toBe(true);
    expect(result.pages[0].anchor).toBe("");
    expect(result.pages[0].elements.map(e=>e.id)).toEqual(["a","c","b"]);
    expect(result.pages[0].elements[0].cue).toBe(cues[0].phrase);
    expect(chalkQualityIssues(result.pages,narration)).toEqual([]);
  });
  it("repairs a whole-page translation without changing text or creating cues",()=>{
    const value=reply();Object.assign(value.pages[0].elements[0],{x:100,y:0});
    const result=repairChalkResponse(JSON.stringify(value),narration,cues);
    expect(result.repaired).toBe(true);
    expect(result.pages[0].elements[0]).toMatchObject({type:"text",text:"Modal auxiliaries",cue:cues[0].phrase});
    expect(chalkQualityIssues(result.pages,narration)).toEqual([]);
  });
  it("rejects invented cues, invalid geometry, truncated data and cross-page reveals",()=>{
    const value=reply();value.pages[0].elements[0].cue="C999";
    expect(()=>repairChalkResponse(JSON.stringify(value),narration,cues)).toThrow(/Cues must match/);
    expect(()=>repairChalkResponse('{"pages":[',narration,cues)).toThrow(/Incomplete/);
    const invalid=reply();Object.assign(invalid.pages[0].elements[0],{x:-10});
    expect(()=>repairChalkResponse(JSON.stringify(invalid),narration,cues)).toThrow(/schema/);
    const overlap=reply();overlap.pages.push({title:"Next",anchor:cues[2].id,elements:[{id:"d",cue:cues[2].id,type:"text",x:100,y:200,text:"Next",size:"md"}]});
    expect(()=>repairChalkResponse(JSON.stringify(overlap),narration,cues)).toThrow(/active page/);
  });
});
describe("Chalk provider fallback",()=>{
  it("uses Qwen first, repairs locally and does not spend a fallback call",async()=>{
    vi.stubEnv("QWEN_API_KEY","private-key");vi.stubEnv("QWEN_TEACHING_SCRIPT_MODEL","qwen/qwen3.8-27b");vi.stubEnv("OPENROUTER_API_KEY","other");
    const fetchMock=vi.fn(async()=>completion(JSON.stringify(reply()),"qwen/qwen3.8-27b"));
    vi.stubGlobal("fetch",fetchMock);
    const attempts:ChalkAttempt[]=[];
    const pages=await generateChalkPages(narration,"grammar",new AbortController().signal,undefined,a=>attempts.push(a));
    expect(pages[0].anchor).toBe("");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body=JSON.parse((fetchMock.mock.calls as unknown as [string,RequestInit][])[0][1].body as string);
    expect(body.model).toBe("qwen/qwen3.8-27b");
    expect(body.messages[1].content).toContain("cue_catalog");
    expect(attempts).toMatchObject([{provider:"Qwen",outcome:"success",actualModel:"qwen/qwen3.8-27b"}]);
    expect(JSON.stringify(attempts)).not.toContain("private-key");
  });
  it("records HTTP and validation failures and continues Qwen → OpenRouter → Kilo",async()=>{
    vi.stubEnv("QWEN_API_KEY","private-key");vi.stubEnv("OPENROUTER_API_KEY","other");vi.stubEnv("KILO_API_KEY","third");
    const fetchMock=vi.fn().mockResolvedValueOnce(new Response("private-key",{status:429})).mockResolvedValueOnce(completion('{"pages":[]}')).mockResolvedValueOnce(completion(JSON.stringify(reply()),"kilo/free"));
    vi.stubGlobal("fetch",fetchMock);const attempts:ChalkAttempt[]=[];
    await generateChalkPages(narration,"grammar",new AbortController().signal,undefined,a=>attempts.push(a));
    expect(attempts).toMatchObject([{provider:"Qwen",statusCode:429},{provider:"OpenRouter",statusCode:422},{provider:"Kilo",outcome:"success"}]);
    expect(fetchMock.mock.calls[1][0]).toContain("openrouter.ai");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).provider.max_price).toEqual({prompt:0,completion:0});
    expect(JSON.stringify(attempts)).not.toContain("private-key");
  });
  it("uses direct Gemini JSON text without a provider-specific union schema",async()=>{
    vi.stubEnv("GEMINI_API_KEY","gemini-private");vi.stubEnv("GEMINI_WHITEBOARD_MODEL","gemini-test");
    geminiModel.mockReturnValue({modelId:"gemini-test"});
    geminiGenerate.mockResolvedValue({text:JSON.stringify(reply()),finishReason:"stop",response:{modelId:"gemini-test"}});
    const attempts:ChalkAttempt[]=[];
    await generateChalkPages(narration,"grammar",new AbortController().signal,undefined,a=>attempts.push(a));
    expect(geminiModel).toHaveBeenCalledWith("gemini-test");
    expect(geminiGenerate.mock.calls[0][0]).not.toHaveProperty("output");
    expect(attempts.at(-1)).toMatchObject({provider:"Gemini",outcome:"success"});
  });
  it("reports absent keys and blocks paid router models without requests",async()=>{
    vi.stubEnv("OPENROUTER_API_KEY","private");vi.stubEnv("OPENROUTER_WHITEBOARD_MODEL","provider/paid");
    const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);const attempts:ChalkAttempt[]=[];
    await expect(generateChalkPages(narration,"grammar",new AbortController().signal,undefined,a=>attempts.push(a))).rejects.toMatchObject({status:424});
    expect(fetchMock).not.toHaveBeenCalled();
    expect(attempts).toHaveLength(4);
    expect(attempts[1]).toMatchObject({outcome:"skipped",reason:"Non-free router model blocked"});
  });
  it("stops immediately when the caller cancels rather than retrying another provider",async()=>{
    vi.stubEnv("QWEN_API_KEY","private");vi.stubEnv("OPENROUTER_API_KEY","other");
    const controller=new AbortController(),fetchMock=vi.fn(async()=>{controller.abort();throw new DOMException("Cancelled","AbortError");});
    vi.stubGlobal("fetch",fetchMock);
    await expect(generateChalkPages(narration,"grammar",controller.signal)).rejects.toMatchObject({name:"AbortError"});
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
