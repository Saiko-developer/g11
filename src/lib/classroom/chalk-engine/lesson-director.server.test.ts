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

import {directorCues} from "./director-timing";
it("stores timing only with the exact approved MP3 and preserves the reviewed revision",async()=>{
  section.mockResolvedValue([{id:clip,narrationHash:hash,text,audioApproved:true,version:{id:"version-1",duration:100},support:{title:"Good Manners",notes:[],focus:[],formulas:[]}}]);
  const {draft,version}=await (await reviewLessonDirector(request("generate"),"admin")).json();
  const anchor=directorCues(draft.pages,draft.narration).find(c=>c.fraction>0)!.anchor;
  const timed={...draft,timing:{duration:100,marks:[{anchor,startSeconds:25}]}};
  expect((await reviewLessonDirector(request("validate",{draft:timed,version}),"admin")).status).toBe(200);
  expect((await reviewLessonDirector(request("approve",{draft:{...timed,timing:{...timed.timing,duration:120}},version}),"admin")).status).toBe(422);
  expect(insert).not.toHaveBeenCalled();
  expect((await reviewLessonDirector(request("approve",{draft:timed,version}),"admin")).status).toBe(200);
  expect(insert.mock.calls[0][0].support.timing).toEqual(timed.timing);
  load.mockResolvedValue({data:[{support:insert.mock.calls[0][0].support}],error:null});
  expect(await (await reviewLessonDirector(request("load"),"admin")).json()).toMatchObject({draft:timed,version});
});
it("lists only exact approved recordings for the selected section",async()=>{
  const response=await reviewLessonDirector(new Request("https://test.invalid/api/teaching-script?mode=lesson-director&unit=1&skill=grammar"),"admin");
  expect(response.status).toBe(200);
  expect((await response.json()).clips).toMatchObject([{id:clip,text,audioApproved:true}]);
  expect(section).toHaveBeenCalledWith(1,"grammar",false,false);
});

import archivedBoards from "@/data/classroom/grade12-unit1-reading-split-board-drafts.json";
import type {Grade12BoardSupport} from "../grade12-board";
it("generates, validates and appends all 24 archived Reading revisions with scoped reads",async()=>{
  for(const [i,script] of archive.entries()){
    const id="split-"+(i+1),versionId="v-"+(i+1);
    const support=(archivedBoards as Record<string,{support:Grade12BoardSupport}>)[String(i+1)]?.support??{title:"Good Manners",notes:[],focus:[],formulas:[]};
    section.mockResolvedValue([{id,narrationHash:hash,text:script.text,audioApproved:true,version:{id:versionId,duration:100},support}]);
    const generated=await reviewLessonDirector(request("generate",{clip:id}),"admin");
    expect(generated.status,id).toBe(200);
    const {draft,version}=await generated.json();
    expect(draft.narration).toBe(script.text);
    expect((await reviewLessonDirector(request("validate",{clip:id,draft,version}),"admin")).status,id).toBe(200);
    expect((await reviewLessonDirector(request("approve",{clip:id,draft,version}),"admin")).status,id).toBe(200);
    expect(insert.mock.calls.at(-1)?.[0]).toMatchObject({clip_id:id,support:{audioVersion:versionId,narration:script.text}});
    expect(section.mock.calls.at(-1)?.at(-1)).toBe(id);
  }
  expect(insert).toHaveBeenCalledTimes(24);
});

it("starts a Studio draft, edits one selected object through the provider and never publishes",async()=>{
  const start=await reviewLessonDirector(request("start"),"admin");
  expect(start.status).toBe(200);
  const {draft,version}=await start.json();
  const element=draft.pages[0].elements[0],replacement={...element,color:"purple"};
  provider.mockImplementationOnce(async(_system,_prompt,_signal,parse)=>parse(JSON.stringify({element:replacement})));
  const response=await reviewLessonDirector(request("edit",{version,draft,command:{instruction:"အရောင်ပြောင်းပါ",selection:{page:0,id:element.id}}}),"admin");
  expect(response.status).toBe(200);const edited=(await response.json()).draft;
  expect(edited.narration).toBe(text);
  expect(edited.pages[0].elements[0]).toEqual(replacement);
  expect(edited.pages[0].elements.slice(1)).toEqual(draft.pages[0].elements.slice(1));
  expect(insert).not.toHaveBeenCalled();
  expect((await reviewLessonDirector(request("edit",{version:"old",draft,command:{instruction:"Make simpler"}}),"admin")).status).toBe(409);
  expect(insert).not.toHaveBeenCalled();
});
it("runs AI quality review without writing, and rejects altered narration before AI editing",async()=>{
  const {draft,version}=await (await reviewLessonDirector(request("start"),"admin")).json();
  provider.mockImplementationOnce(async(_system,_prompt,_signal,parse)=>parse(JSON.stringify({findings:["Check the arrow direction"]})));
  const reviewed=await reviewLessonDirector(request("review-quality",{draft,version}),"admin");
  expect(await reviewed.json()).toMatchObject({findings:["Check the arrow direction"]});
  expect((await reviewLessonDirector(request("edit",{version,draft:{...draft,narration:"different"},command:{instruction:"Change text"}}),"admin")).status).toBe(422);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(insert).not.toHaveBeenCalled();
});
