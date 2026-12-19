import { describe,it,expect,vi,beforeEach } from "vitest";
const { admin,section,upsert,generate }=vi.hoisted(()=>({admin:vi.fn(),section:vi.fn(),upsert:vi.fn(),generate:vi.fn()}));
vi.mock("../db.server",()=>({classroomAdmin:admin}));
vi.mock("../grade12-board.server",()=>({grade12BoardSection:section}));
vi.mock("@/lib/permanent-audio/store.server",()=>({audioDb:()=>({from:()=>({upsert})})}));
vi.mock("./generate.server",async(importOriginal)=>({...await importOriginal<typeof import("./generate.server")>(),generateChalkPages:generate}));
import {reviewChalk} from "./review.server";
import {ChalkGenerationError} from "./generate.server";
import {chalkHash} from "./record.server";
const hash="a".repeat(64),clip="clip-1",text="A subject starts a sentence.";
const pages=[{title:"Subject",anchor:"",elements:[{type:"text",id:"subject",cue:"subject",x:100,y:100,text:"Subject"}]}];
const request=(action:string,extra:object={})=>new Request("https://test.invalid/api/teaching-script?mode=chalk-scene&unit=4&skill=grammar",{method:"POST",body:JSON.stringify({action,clip,hash,...extra})});
beforeEach(()=>{vi.clearAllMocks();admin.mockResolvedValue(true);section.mockResolvedValue([{id:clip,narrationHash:hash,text,audioApproved:true,version:{id:"approved"}}]);upsert.mockResolvedValue({error:null});generate.mockResolvedValue(pages);});
describe("Chalk admin generation",()=>{
  it("does not call AI or storage for non-admin requests",async()=>{admin.mockResolvedValue(false);expect((await reviewChalk(request("generate"),"admin")).status).toBe(403);expect(generate).not.toHaveBeenCalled();expect(upsert).not.toHaveBeenCalled();});
  it("previews using stored approved text and never saves on generation",async()=>{expect((await reviewChalk(request("generate"),"admin")).status).toBe(200);expect(generate).toHaveBeenCalledWith(text,"grammar",expect.any(AbortSignal),expect.objectContaining({unit:4,clipNumber:1,clipCount:1}),expect.any(Function));expect(upsert).not.toHaveBeenCalled();});
  it("grounds generation in neighboring approved narration, not unapproved drafts",async()=>{
    section.mockResolvedValue([
      {id:"previous",text:"Prior approved example",audioApproved:true},
      {id:clip,narrationHash:hash,text,audioApproved:true,version:{id:"approved"}},
      {id:"next",text:"Unapproved content",audioApproved:false},
    ]);
    expect((await reviewChalk(request("generate"),"admin")).status).toBe(200);
    expect(generate).toHaveBeenCalledWith(text,"grammar",expect.any(AbortSignal),expect.objectContaining({clipNumber:2,clipCount:3,previous:"Prior approved example",next:undefined}),expect.any(Function));
  });
  it("returns sanitized per-provider failures without publishing anything",async()=>{
    generate.mockImplementationOnce(async(_text,_skill,_signal,_context,onAttempt)=>{
      onAttempt({provider:"Qwen",model:"qwen-plus",outcome:"failed",durationMs:800,reason:"Rate limit or quota reached",statusCode:429});
      throw new ChalkGenerationError(429);
    });
    const response=await reviewChalk(request("generate"),"admin");
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({attempts:[{provider:"Qwen",statusCode:429}]});
    expect(upsert).not.toHaveBeenCalled();
  });
  it("saves only a separately namespaced record after explicit approval",async()=>{expect((await reviewChalk(request("approve",{pages}),"admin")).status).toBe(200);expect(upsert).toHaveBeenCalledWith(expect.objectContaining({clip_id:clip,narration_hash:chalkHash(clip,hash),support:{kind:"chalk-pages-v1",pages}}),expect.anything());});
  it("rejects a stale or unavailable recording",async()=>{section.mockResolvedValue([{id:clip,narrationHash:"b".repeat(64),text,audioApproved:true,version:{id:"approved"}}]);expect((await reviewChalk(request("approve",{pages}),"admin")).status).toBe(409);expect(upsert).not.toHaveBeenCalled();});
});
