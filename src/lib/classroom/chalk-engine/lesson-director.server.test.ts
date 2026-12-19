import {describe,it,expect,vi,beforeEach} from "vitest";
import archive from "@/data/classroom/grade12-unit1-reading-split-scripts.json";
const {admin,section,insert,provider,load}=vi.hoisted(()=>({admin:vi.fn(),section:vi.fn(),insert:vi.fn(),provider:vi.fn(),load:vi.fn()}));
vi.mock("../db.server",()=>({classroomAdmin:admin}));
vi.mock("../grade12-board.server",()=>({grade12BoardSection:section}));
vi.mock("@/lib/permanent-audio/store.server",()=>({audioDb:()=>({from:()=>{const q={insert,select:()=>q,eq:()=>q,order:()=>q,limit:load};return q;}})}));
vi.mock("./generate.server",async(importOriginal)=>({...await importOriginal<typeof import("./generate.server")>(),requestDirector:provider}));
import {reviewLessonDirector} from "./lesson-director.server";
const clip="clip-1",hash="a".repeat(64),text=archive[3].text;
const request=(action:string,extra:object={})=>new Request("https://test.invalid/api/teaching-script?mode=lesson-director&unit=1&skill=reading",{method:"POST",body:JSON.stringify({action,mode:"whiteboard",clip,hash,...extra})});
beforeEach(()=>{vi.clearAllMocks();admin.mockResolvedValue(true);section.mockResolvedValue([{id:clip,narrationHash:hash,text,audioApproved:true,version:{id:"version-1"},support:{title:"Good Manners",notes:[],focus:[],formulas:[]}}]);insert.mockResolvedValue({error:null});load.mockResolvedValue({data:[],error:null});});
describe("Director approval isolation",()=>{
  it("denies non-admin",async()=>{admin.mockResolvedValue(false);expect((await reviewLessonDirector(request("generate"),"admin")).status).toBe(403);expect(section).not.toHaveBeenCalled();});
  it("generates local draft, validates and appends only after approval",async()=>{
    const res=await reviewLessonDirector(request("generate"),"admin");expect(res.status).toBe(200);const {draft,version}=await res.json();expect(draft.narration).toBe(text);expect(provider).not.toHaveBeenCalled();expect(insert).not.toHaveBeenCalled();
    expect((await reviewLessonDirector(request("validate",{draft,version}),"admin")).status).toBe(200);expect(insert).not.toHaveBeenCalled();
    expect((await reviewLessonDirector(request("approve",{draft,version:"old"}),"admin")).status).toBe(409);expect(insert).not.toHaveBeenCalled();
    expect((await reviewLessonDirector(request("approve",{draft,version}),"admin")).status).toBe(200);
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({clip_id:clip,support:expect.objectContaining({kind:"intelligent-director-v1",sourceHash:hash,audioVersion:version,narration:text})}));
  });
  it("rejects changed whiteboard narration and stages complete revision only",async()=>{
    const {draft,version}=await (await reviewLessonDirector(request("generate"),"admin")).json();
    expect((await reviewLessonDirector(request("approve",{draft:{...draft,narration:"changed"},version}),"admin")).status).toBe(422);
    const complete={...draft,narration:text+" နားလည်ပြီလား။"};
    provider.mockImplementationOnce(async(_system,_prompt,_signal,parse)=>parse(JSON.stringify(complete)));
    const response=await reviewLessonDirector(request("generate",{mode:"complete"}),"admin");
    expect(response.status).toBe(200);expect(insert).not.toHaveBeenCalled();
    const saved=await reviewLessonDirector(request("approve",{mode:"complete",draft:complete,version}),"admin");
    expect(await saved.json()).toMatchObject({approved:true,staged:true});
    expect(insert).toHaveBeenCalledTimes(1);
    const record=insert.mock.calls[0][0].support;
    load.mockResolvedValue({data:[{support:record}],error:null});
    const recovered=await reviewLessonDirector(request("load",{mode:"complete"}),"admin");
    expect(await recovered.json()).toMatchObject({draft:complete,reviewed:true,version});
    expect(insert).toHaveBeenCalledTimes(1);
  });
});
