import { afterEach,expect,it,vi } from "vitest";
import { createHash } from "node:crypto";
import { academyAudioSource,importApprovedStudioAudio } from "./studio-transfer.server";

const mocks=vi.hoisted(()=>({clip:vi.fn(),row:vi.fn(),version:vi.fn(),importMp3:vi.fn()}));
vi.mock("./catalog.server",()=>({findAudioClip:mocks.clip}));
vi.mock("./import.server",()=>({importLessonMp3:mocks.importMp3}));
vi.mock("./store.server",()=>({version:mocks.version,
  audioDb:()=>({from:()=>({select:()=>({eq:()=>({maybeSingle:mocks.row})})})})}));
afterEach(()=>{vi.resetAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals();});

it.each([10,11,12])("returns exact registered Grade %i narration and imports only into review",async grade=>{
  const token="t".repeat(48);
  vi.stubEnv("OWL_ACADEMY_BRIDGE","true");
  vi.stubEnv("OWL_WHITEBOARD_PILOT_SOURCE_TOKEN",token);
  vi.stubEnv("OWL_WHITEBOARD_PILOT_READ_TOKEN",token);
  vi.stubEnv("OWL_WHITEBOARD_PILOT_STUDIO_ORIGIN","https://studio.example");
  const url="https://academy.example/api/academy-bridge/audio-source";
  const request=(auth?:string)=>new Request(url,{method:"POST",headers:auth?{authorization:"Bearer "+auth}:{},
    body:JSON.stringify({clip:"fixture"})});
  expect((await academyAudioSource(request())).status).toBe(401);
  expect(mocks.clip).not.toHaveBeenCalled();
  const text="Exact narration",scriptHash="a".repeat(64);
  const narrationHash=createHash("sha256").update(text).digest("hex");
  mocks.clip.mockResolvedValue({id:"fixture",grade,unit:2,section:"reading",lesson_id:"lesson",
    segment_id:"segment",segment_order:1,script_hash:scriptHash,script_version:"original",text});
  mocks.row.mockResolvedValue({data:{script_hash:scriptHash,script_version:"original"},error:null});
  const source=await academyAudioSource(request(token));
  expect(source.status).toBe(200);
  expect(await source.json()).toMatchObject({clip:"fixture",grade,lessonId:"lesson",narration:text,narrationHash});
  const fetch=vi.fn().mockResolvedValue(new Response(new Uint8Array([1,2,3]),{headers:{"content-type":"audio/mpeg"}}));
  vi.stubGlobal("fetch",fetch);
  mocks.importMp3.mockImplementation(async(req,id,owner)=>{
    expect(req.headers.get("x-audio-script-reviewed")).toBe(narrationHash);
    expect([id,owner]).toEqual(["fixture","admin"]);
    return Response.json({versionId:"pending"},{status:201});
  });
  const transfer=(origin="https://academy.example")=>new Request(url,{method:"POST",headers:{origin},
    body:JSON.stringify({confirmed:true})});
  expect((await importApprovedStudioAudio(transfer("https://other.example"),"fixture","admin")).status).toBe(403);
  expect(fetch).not.toHaveBeenCalled();
  expect((await importApprovedStudioAudio(transfer(),"fixture","admin")).status).toBe(201);
  expect(mocks.importMp3).toHaveBeenCalledOnce();
  mocks.row.mockResolvedValue({data:{script_hash:scriptHash,script_version:"original",approved_version:"approved"},error:null});
  mocks.version.mockResolvedValue({id:"approved",status:"approved"});
  expect((await importApprovedStudioAudio(transfer(),"fixture","admin")).status).toBe(409);
  expect(fetch).toHaveBeenCalledOnce();
});
