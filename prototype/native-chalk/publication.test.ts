import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {fixture} from "./fixture";
import {lessons} from "./catalog";
import {lessonStages,parseV2Segment,type Stage} from "./segment-v2";
import {NoNativeProviderError} from "./generation";
import {createHash} from "node:crypto";
const {generate,voice}=vi.hoisted(()=>({generate:vi.fn(),voice:vi.fn()}));
vi.mock("./generation-v2",async importOriginal=>({...(await importOriginal<typeof import("./generation-v2")>()),generateV2Segment:generate}));
vi.mock("./providers",()=>({nativeChalkProviders:()=>[]}));
vi.mock("./voice-server",()=>({generateVoice:voice,NativeVoiceError:class extends Error{}}));
import {pilotRequest,previousLessonKey,v1LessonKey,lessonKey,segmentKey} from "./server";
const rows=new Map<string,any>();
const admin="00000000-0000-4000-8000-000000000001";
const request=(action:string,body:unknown,user=admin,isAdmin=true)=>pilotRequest(new Request("http://localhost",{method:"POST",body:JSON.stringify(body)}),user,action,false,isAdmin);
const lesson=lessons[0],oldClip=fixture(lesson),stages=lessonStages(lesson);
const sourceSpeech="ဒီနေရာမှာ စာကြောင်းရဲ့ အဓိပ္ပာယ်ကို အရင်နားလည်ဖို့ လိုပါတယ်။ ကြိယာပုံစံကို ဘာကြောင့် သုံးထားလဲဆိုတာ ဆက်ပြီး စဉ်းစားကြည့်ပါ။ ".repeat(2);
const fakeSegment=(stage:Stage,index:number)=>{
 const show=stage.examples?.join("\n")??stage.title;
 return {segment:parseV2Segment(JSON.stringify({beats:[{say:show+" "+sourceSpeech,show}]}),stage,index).segment,metrics:{provider:"mock",elapsedMs:1,inputTokens:2,outputTokens:3,totalTokens:5,firstTextMs:null,repaired:false,regenerated:false,diagnostics:[]}};
};
async function finish(user=admin){
 let r:Response;
 for(let i=0;i<=stages.length;i++){
  r=await request("lesson",{mode:"live",id:lesson.id},user);
  if(r.status!==202)return r;
 }
 throw Error("Unexpected non-terminating progress");
}
beforeEach(()=>{
 rows.clear();vi.stubEnv("SUPABASE_URL","https://test.invalid");vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","fake-test-service-role-with-32-characters");
 generate.mockReset();generate.mockImplementation(async(_providers,_system,_prompt,stage,index)=>fakeSegment(stage,index));
 voice.mockReset();voice.mockImplementation(async()=>{
  const b=Buffer.alloc(4844,1);b.write("RIFF",0);b.writeUInt32LE(b.length-8,4);b.write("WAVE",8);b.writeUInt32LE(24000,24);b.writeUInt32LE(b.length-44,40);
  return {bytes:b,duration:.1,mime:"audio/wav",model:"gemini-4-live",ms:1,attempts:[]};
 });
 vi.stubGlobal("fetch",vi.fn(async(input:string,init:RequestInit)=>{
  const url=new URL(input),body=init.body?JSON.parse(String(init.body)):null;
  if(url.pathname.endsWith("/native_chalk_claim")){
   if(rows.has(body.p_key))return Response.json(false);
   rows.set(body.p_key,{state:"generating",lease_token:body.p_token,payload:null,approved_at:null});return Response.json(true);
  }
  if(url.pathname.endsWith("/native_chalk_publish")){
   if(body.p_voice_keys.some((k:string)=>rows.get(k)?.state!=="ready"))return Response.json(false);
   rows.get(body.p_key).approved_at="now";return Response.json(true);
  }
  const key=url.searchParams.get("cache_key")?.slice(3)??"",row=rows.get(key);
  if(init.method==="GET")return Response.json(row?[row]:[]);
  if(row?.lease_token!==url.searchParams.get("lease_token")?.slice(3))return Response.json([]);
  if(init.method==="PATCH"){Object.assign(row,body);return Response.json([row])}
  if(init.method==="DELETE"){rows.delete(key);return Response.json([row])}
  return Response.json({}, {status:500});
 }));
});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()});
it("generates one source-grounded step per request, persists it and publishes only complete verified audio",async()=>{
 const first=await request("lesson",{mode:"live",id:lesson.id});
 expect(first.status).toBe(202);expect(await first.json()).toMatchObject({completed:1,total:stages.length});
 expect(generate).toHaveBeenCalledTimes(1);
 expect(rows.get(segmentKey(lessonKey(lesson),0)).state).toBe("ready");
 expect(rows.has(lessonKey(lesson))).toBe(false);
 const res=await finish();expect(res.status).toBe(200);const d=await res.json();expect(d.approved).toBe(false);
 const prompt=generate.mock.calls[0][2];expect(prompt).toContain("textbook");expect(prompt).not.toContain("deliveryReference");
 expect(d.clip.segments).toHaveLength(stages.length);
 expect((await request("published",{id:lesson.id},"student",false)).status).toBe(404);
 expect((await request("approve",{id:lesson.id,clipId:d.clipId})).status).toBe(409);
 expect((await finish()).status).toBe(200);expect(generate).toHaveBeenCalledTimes(stages.length);
 for(const s of d.clip.segments)expect((await request("voice",{text:s.narration,voiceTicket:d.voiceTicket})).status).toBe(200);
 expect((await request("approve",{id:lesson.id,clipId:d.clipId})).status).toBe(200);
 expect((await request("published",{id:lesson.id},"student",false)).status).toBe(200);
 const audio=await request("published-voice",{id:lesson.id,segment:0,clipId:d.clipId},"student",false);
 expect(audio.status).toBe(200);expect(audio.headers.get("content-type")).toBe("audio/wav");
 expect(voice).toHaveBeenCalledTimes(stages.length);
 expect((await request("voice",{text:d.clip.segments[0].narration},"student",false)).status).toBe(403);
 expect((await request("approve",{id:lesson.id,clipId:d.clipId},"student",false)).status).toBe(403);
 expect((await request("approve",{id:lesson.id,clipId:segmentKey(d.clipId,0)})).status).toBe(409);
});
it("prevents duplicate cross-request generation and resumes a failed step without regenerating previous steps",async()=>{
 let release!:()=>void;
 generate.mockImplementationOnce(async(_p,_s,_u,stage,index)=>{await new Promise<void>(r=>{release=r});return fakeSegment(stage,index)});
 const first=request("lesson",{mode:"live",id:lesson.id});
 await vi.waitFor(()=>expect(generate).toHaveBeenCalledTimes(1));
 const second=await request("lesson",{mode:"live",id:lesson.id},"second-admin");
 expect(second.status).toBe(429);
 release();expect((await first).status).toBe(202);
 generate.mockRejectedValueOnce(new NoNativeProviderError("mock failure"));
 const failed=await request("lesson",{mode:"live",id:lesson.id});
 expect(failed.status).toBe(424);expect((await failed.json()).error).toContain("1 completed steps are saved");
 expect(rows.get(segmentKey(lessonKey(lesson),0)).state).toBe("ready");
 expect(rows.has(segmentKey(lessonKey(lesson),1))).toBe(false);
 expect((await finish("second-admin")).status).toBe(200);
 expect(generate.mock.calls.map(c=>c[4])).toEqual([0,1,1,2,3,4,5]);
});
it("fails closed if the durable cache is unavailable",async()=>{
 vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","");
 expect((await request("lesson",{mode:"live",id:lesson.id})).status).toBe(424);
 expect(generate).not.toHaveBeenCalled();
});
it("keeps both V1 and earlier approved revisions and pinned audio until the new draft is approved",async()=>{
 const previous=previousLessonKey(lesson),v1=v1LessonKey(lesson);
 rows.set(previous,{state:"ready",payload:{clip:oldClip,metrics:{provider:"old"}},approved_at:"now"});
 rows.set(v1,{state:"ready",payload:{clip:oldClip,metrics:{provider:"v1"}},approved_at:"now"});
 expect((await (await request("published",{id:lesson.id},"student",false)).json()).clipId).toBe(v1);
 const draft=await (await finish()).json();expect(draft.clipId).not.toBe(v1);
 expect((await (await request("published",{id:lesson.id},"student",false)).json()).clipId).toBe(v1);
 // Seed the exact old voice hash and verify that pinned old playback still reads
 // the unchanged Gemini audio without calling a provider.
 const oldKey="voice-"+createHash("sha256").update("native-chalk-textbook-only-v2gemini-4-live/sadaltager-v1"+oldClip.segments[0].narration).digest("hex");
 const oldVoice=await voice(oldClip.segments[0].narration);
 rows.set(oldKey,{state:"ready",payload:{...oldVoice,bytes:oldVoice.bytes.toString("base64")},approved_at:null});
 for(const s of draft.clip.segments)expect((await request("voice",{text:s.narration,voiceTicket:draft.voiceTicket})).status).toBe(200);
 expect((await request("approve",{id:lesson.id,clipId:draft.clipId})).status).toBe(200);
 expect((await (await request("published",{id:lesson.id},"student",false)).json()).clipId).toBe(draft.clipId);
 const voiceCalls=voice.mock.calls.length;
 for(const clipId of [v1,previous]){
  const pinned=await request("published-voice",{id:lesson.id,segment:0,clipId},"student",false);
  expect(pinned.status).toBe(200);expect(Buffer.from(await pinned.arrayBuffer())).toEqual(oldVoice.bytes);
 }
 expect(voice).toHaveBeenCalledTimes(voiceCalls);
 expect(rows.get(previous).approved_at).toBe("now");expect(rows.get(v1).approved_at).toBe("now");
});
