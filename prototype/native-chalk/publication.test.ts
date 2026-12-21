import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {fixture} from "./fixture";
import {lessons} from "./catalog";
const {generate,voice}=vi.hoisted(()=>({generate:vi.fn(),voice:vi.fn()}));
vi.mock("./generation",async importOriginal=>({...(await importOriginal<typeof import("./generation")>()),generateNativeClip:generate}));
vi.mock("./providers",()=>({nativeChalkProviders:()=>[]}));
vi.mock("./voice-server",()=>({generateVoice:voice,NativeVoiceError:class extends Error{}}));
import {pilotRequest} from "./server";
const rows=new Map<string,any>();
const admin="00000000-0000-4000-8000-000000000001";
const request=(action:string,body:unknown,user=admin,isAdmin=true)=>pilotRequest(new Request("http://localhost",{method:"POST",body:JSON.stringify(body)}),user,action,false,isAdmin);
const lesson=lessons[0],clip=fixture(lesson);
beforeEach(()=>{
 rows.clear();vi.stubEnv("SUPABASE_URL","https://test.invalid");vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","fake-test-service-role-with-32-characters");
 generate.mockReset();generate.mockResolvedValue({clip,metrics:{provider:"mock"}});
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
it("uses only textbook inputs, deduplicates, requires full audio, and publishes read-only",async()=>{
 const res=await request("lesson",{mode:"live",id:lesson.id});
 expect(res.status).toBe(200);const d=await res.json();expect(d.approved).toBe(false);
 const prompt=generate.mock.calls[0][2];expect(prompt).toContain("textbook");expect(prompt).not.toContain("deliveryReference");expect(lesson).not.toHaveProperty("style");
 expect((await request("published",{id:lesson.id},"student",false)).status).toBe(404);
 expect((await request("approve",{id:lesson.id,clipId:d.clipId})).status).toBe(409);
 expect((await request("lesson",{mode:"live",id:lesson.id})).status).toBe(200);expect(generate).toHaveBeenCalledTimes(1);
 for(const s of clip.segments)expect((await request("voice",{text:s.narration,voiceTicket:d.voiceTicket})).status).toBe(200);
 expect((await request("approve",{id:lesson.id,clipId:d.clipId})).status).toBe(200);
 expect((await request("published",{id:lesson.id},"student",false)).status).toBe(200);
 const audio=await request("published-voice",{id:lesson.id,segment:0},"student",false);
 expect(audio.status).toBe(200);expect(audio.headers.get("content-type")).toBe("audio/wav");
 expect(voice).toHaveBeenCalledTimes(clip.segments.length);
 expect((await request("voice",{text:clip.segments[0].narration},"student",false)).status).toBe(403);
 expect((await request("approve",{id:lesson.id,clipId:d.clipId},"student",false)).status).toBe(403);
});
it("prevents duplicate cross-request generation when another lease exists",async()=>{
 let release!:()=>void;
 generate.mockImplementationOnce(async()=>{await new Promise<void>(r=>{release=r});return {clip,metrics:{provider:"mock"}}});
 const first=request("lesson",{mode:"live",id:lesson.id});
 await vi.waitFor(()=>expect(generate).toHaveBeenCalledTimes(1));
 const second=await request("lesson",{mode:"live",id:lesson.id},"second-admin");
 expect(second.status).toBe(429);
 release();expect((await first).status).toBe(200);
 expect((await request("lesson",{mode:"live",id:lesson.id},"second-admin")).status).toBe(200);
 expect(generate).toHaveBeenCalledTimes(1);
});
it("fails closed if the durable cache is unavailable",async()=>{
 vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","");
 expect((await request("lesson",{mode:"live",id:lesson.id})).status).toBe(424);
 expect(generate).not.toHaveBeenCalled();
});
it("keeps a previously approved revision available until the upgraded draft is published",async()=>{
 const {previousLessonKey}=await import("./server");
 const previous=previousLessonKey(lesson);
 rows.set(previous,{state:"ready",payload:{clip,metrics:{provider:"old"}},approved_at:"now"});
 const draft=await (await request("lesson",{mode:"live",id:lesson.id})).json();
 expect(draft.clipId).not.toBe(previous);
 const published=await (await request("published",{id:lesson.id},"student",false)).json();
 expect(published.clipId).toBe(previous);
 for(const s of clip.segments)await request("voice",{text:s.narration,voiceTicket:draft.voiceTicket});
 expect((await request("approve",{id:lesson.id,clipId:draft.clipId})).status).toBe(200);
 expect((await (await request("published",{id:lesson.id},"student",false)).json()).clipId).toBe(draft.clipId);
 expect((await request("published-voice",{id:lesson.id,segment:0,clipId:previous},"student",false)).status).toBe(200);
 expect(rows.get(previous).approved_at).toBe("now");
});
