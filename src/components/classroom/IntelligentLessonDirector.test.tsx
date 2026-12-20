import {fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {IntelligentLessonDirector} from "./IntelligentLessonDirector";
const clip={id:"approved-clip",order:1,text:"Thus, manners can be good or bad, polite or impolite. Translation.",narrationHash:"a".repeat(64),audioApproved:true};
const pages=[{title:"Reading",anchor:"",elements:[
  {id:"source",type:"text",cue:"",x:50,y:85,text:"Thus, manners can be good or bad, polite or impolite."},
  {id:"mark",type:"highlight",cue:"Translation",target:"source",style:"underline"}
]}];
afterEach(()=>vi.unstubAllGlobals());
it("requires a review after every drawing edit and approves only the selected exact recording",async()=>{
  const fetcher=vi.fn(async(_url:string,init:RequestInit)=>{
    const input=JSON.parse(String(init.body));
    return Response.json(input.action==="generate"?{draft:{narration:clip.text,pages},version:"version-1"}:input.action==="validate"?{valid:true}:{approved:true});
  });
  vi.stubGlobal("fetch",fetcher);
  render(<IntelligentLessonDirector skill="reading" clips={[clip,{...clip,id:"unapproved",audioApproved:false}]}/>);
  expect(screen.queryByRole("option",{name:/unapproved/})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Generate draft"}));
  await screen.findByText("Draft ready. Review, edit and validate before approval.");
  const narration=screen.getByRole("textbox",{name:"Narration"}) as HTMLTextAreaElement;
  expect(narration.readOnly).toBe(true);
  expect(narration.value).toBe(clip.text);
  expect(screen.getByRole("button",{name:"Approve visual revision"})).toBeDisabled();
  fireEvent.change(screen.getByRole("slider",{name:"Preview narration position"}),{target:{value:"1"}});
  fireEvent.click(screen.getByRole("button",{name:"Validate draft"}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Approve visual revision"})).toBeEnabled());
  fireEvent.change(screen.getByRole("textbox",{name:"Drawing actions JSON"}),{target:{value:JSON.stringify(pages)}});
  expect(screen.getByRole("button",{name:"Approve visual revision"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Validate draft"}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Approve visual revision"})).toBeEnabled());
  fireEvent.click(screen.getByRole("button",{name:"Approve visual revision"}));
  await screen.findByText(/Approved new visual revision/);
  expect(JSON.parse(String(fetcher.mock.calls.at(-1)?.[1].body))).toMatchObject({action:"approve",mode:"whiteboard",clip:clip.id,hash:clip.narrationHash,version:"version-1",draft:{narration:clip.text}});
});

import archived from "@/data/classroom/grade12-unit1-reading-split-scripts.json";
import archivedBoards from "@/data/classroom/grade12-unit1-reading-split-board-drafts.json";
import { grade12Unit1Lessons } from "@/data/classroom/grade12-unit1";
import { localDirectorDraft,directorIssues,type DirectorSkill } from "@/lib/classroom/chalk-engine/lesson-director";
import type { Grade12BoardSupport } from "@/lib/classroom/grade12-board";

it.each(["reading","grammar","writing"] as const)("can operate each %s recording in sequence using the actual local planner",async(skill:DirectorSkill)=>{
  const texts=skill==="reading"?archived.map(c=>c.text):skill==="grammar"?grade12Unit1Lessons.grammar.existingAudio!.map(c=>c.text):grade12Unit1Lessons.writing.segments.map(s=>s.explanation+" "+s.reasoning);
  const recordings=texts.map((text,i)=>({...clip,id:"clip-"+(i+1),order:i+1,text}));
  const approved:string[]=[];
  const fetcher=vi.fn(async(url:string,init:RequestInit)=>{
    expect(url).toContain("skill="+skill);
    const input=JSON.parse(String(init.body)), recording=recordings.find(r=>r.id===input.clip)!;
    const support=(skill==="reading"?(archivedBoards as Record<string,{support:Grade12BoardSupport}>)[String(recording.order)]?.support:undefined)??{title:"Good Manners",notes:[],focus:[],formulas:[]};
    const version="version-"+recording.order;
    if(input.action==="generate")return Response.json({draft:localDirectorDraft(skill,recording.id,recording.text,support),version});
    expect(input.version).toBe(version);
    expect(directorIssues(input.draft,skill,recording.text,"whiteboard")).toEqual([]);
    if(input.action==="approve")approved.push(recording.id);
    return Response.json(input.action==="approve"?{approved:true}:{valid:true});
  });
  vi.stubGlobal("fetch",fetcher);
  render(<IntelligentLessonDirector skill={skill} clips={recordings}/>);
  for(const recording of recordings){
    const selector=screen.getByLabelText("Approved recording");
    expect(selector).toBeEnabled();
    fireEvent.change(selector,{target:{value:recording.id}});
    fireEvent.click(screen.getByRole("button",{name:"Generate draft"}));
    await screen.findByText("Draft ready. Review, edit and validate before approval.");
    expect(screen.getByRole("textbox",{name:"Narration"})).toHaveValue(recording.text);
    fireEvent.change(screen.getByRole("slider",{name:"Preview narration position"}),{target:{value:"1"}});
    fireEvent.click(screen.getByRole("button",{name:"Validate draft"}));
    await waitFor(()=>expect(screen.getByRole("button",{name:"Approve visual revision"})).toBeEnabled());
    fireEvent.click(screen.getByRole("button",{name:"Approve visual revision"}));
    await screen.findByText(/Approved new visual revision/);
  }
  expect(approved).toEqual(recordings.map(r=>r.id));
},30000);

it("switches away from a hung request and ignores its late result",async()=>{
  let finish!:(r:Response)=>void;
  const fetcher=vi.fn(()=>new Promise<Response>(r=>{finish=r;}));
  vi.stubGlobal("fetch",fetcher);
  render(<IntelligentLessonDirector skill="reading" clips={[clip,{...clip,id:"clip-7",order:7}]}/>);
  fireEvent.click(screen.getByRole("button",{name:"Generate draft"}));
  expect(screen.getByLabelText("Approved recording")).toBeEnabled();
  fireEvent.change(screen.getByLabelText("Approved recording"),{target:{value:"clip-7"}});
  expect(screen.getByRole("button",{name:"Generate draft"})).toBeEnabled();
  expect(fetcher).toHaveBeenCalledTimes(1);
  finish(Response.json({draft:{narration:clip.text,pages},version:"old"}));
  await waitFor(()=>expect(screen.queryByRole("textbox",{name:"Narration"})).toBeNull());
});

it("edits the approved recording timing, invalidates review, and releases audio on clip switch",async()=>{
  const create=vi.fn(()=>"blob:preview"),revoke=vi.fn(),pause=vi.spyOn(HTMLMediaElement.prototype,"pause").mockImplementation(()=>{});
  const oldCreate=URL.createObjectURL,oldRevoke=URL.revokeObjectURL;
  URL.createObjectURL=create;URL.revokeObjectURL=revoke;
  try{
    const fetcher=vi.fn(async(url:string,init:RequestInit)=>{
      if(url.includes("audio-manager"))return new Response(new Uint8Array([1,2,3]),{headers:{"Content-Type":"audio/mpeg"}});
      const input=JSON.parse(String(init.body));
      return Response.json(input.action==="generate"?{draft:{narration:clip.text,pages},version:"version-1"}:input.action==="validate"?{valid:true}:{approved:true});
    });
    vi.stubGlobal("fetch",fetcher);
    const {container}=render(<IntelligentLessonDirector skill="reading" clips={[clip,{...clip,id:"clip-7",order:7}]}/>);
    fireEvent.click(screen.getByRole("button",{name:"Generate draft"}));
    await screen.findByText("Draft ready. Review, edit and validate before approval.");
    fireEvent.click(screen.getByRole("button",{name:"Preview with approved MP3"}));
    await waitFor(()=>expect(container.querySelector("audio")).not.toBeNull());
    const audio=container.querySelector("audio")!;
    Object.defineProperty(audio,"duration",{value:100,configurable:true});
    fireEvent(audio,new Event("loadedmetadata"));
    await screen.findByRole("region",{name:"Visual timing editor"});
    fireEvent.click(screen.getByRole("button",{name:"Validate draft"}));
    await waitFor(()=>expect(screen.getByRole("button",{name:"Approve visual revision"})).toBeEnabled());
    fireEvent.change(screen.getByRole("spinbutton",{name:"Cue seconds"}),{target:{value:"30"}});
    expect(screen.getByRole("button",{name:"Approve visual revision"})).toBeDisabled();
    fireEvent.click(screen.getByRole("button",{name:"Preview cue"}));
    expect(audio.currentTime).toBe(30);
    fireEvent.click(screen.getByRole("button",{name:"Undo"}));
    expect(screen.getByRole("spinbutton",{name:"Cue seconds"})).not.toHaveValue(30);
    fireEvent.change(screen.getByRole("spinbutton",{name:"Cue seconds"}),{target:{value:"35"}});
    fireEvent.click(screen.getByRole("button",{name:"Validate draft"}));
    await waitFor(()=>expect(screen.getByRole("button",{name:"Approve visual revision"})).toBeEnabled());
    fireEvent.click(screen.getByRole("button",{name:"Approve visual revision"}));
    await screen.findByText(/Approved new visual revision/);
    expect(JSON.parse(String(fetcher.mock.calls.at(-1)?.[1].body))).toMatchObject({draft:{timing:{duration:100,marks:[{anchor:"Translation",startSeconds:35}]}}});
    fireEvent.change(screen.getByLabelText("Approved recording"),{target:{value:"clip-7"}});
    expect(container.querySelector("audio")).toBeNull();
    expect(revoke).toHaveBeenCalledWith("blob:preview");
    expect(pause).toHaveBeenCalled();
  }finally{URL.createObjectURL=oldCreate;URL.revokeObjectURL=oldRevoke;pause.mockRestore();}
});

it("edits a board manually, applies only reviewed AI proposals and revalidates before publishing",async()=>{
  const calls:string[]=[];
  const fetcher=vi.fn(async(_url:string,init:RequestInit)=>{
    const input=JSON.parse(String(init.body));calls.push(input.action);
    if(input.action==="start")return Response.json({draft:{narration:clip.text,pages},version:"version-1"});
    if(input.action==="edit"){
      expect(input.command.selection).toEqual({page:0,id:"source"});
      expect(input.command.profile).toBe("Minimal original sentences");
      return Response.json({draft:{...input.draft,pages:[{...input.draft.pages[0],elements:[{...input.draft.pages[0].elements[0],color:"green"},...input.draft.pages[0].elements.slice(1)]}]},version:"version-1"});
    }
    return Response.json(input.action==="validate"?{valid:true}:{approved:true});
  });
  vi.stubGlobal("fetch",fetcher);
  render(<IntelligentLessonDirector skill="reading" clips={[clip]} owner="studio-test"/>);
  fireEvent.click(screen.getByRole("button",{name:"Open Whiteboard Studio"}));
  await screen.findByRole("region",{name:"Whiteboard Studio"});
  fireEvent.click(screen.getByRole("button",{name:"+ arrow"}));
  expect((screen.getByLabelText("Selected object") as HTMLSelectElement).value).toMatch(/^studio-/);
  fireEvent.click(screen.getByRole("button",{name:"Undo edit"}));
  expect(screen.getByRole("button",{name:"Redo edit"})).toBeEnabled();
  fireEvent.change(screen.getByLabelText("Selected object"),{target:{value:"source"}});
  fireEvent.change(screen.getByLabelText(/Teaching style/),{target:{value:"Minimal original sentences"}});
  fireEvent.click(screen.getByRole("button",{name:"Save teaching style"}));
  fireEvent.change(screen.getByLabelText("AI editing command"),{target:{value:"စာသားကို အစိမ်းရောင်ပြောင်းပါ"}});
  fireEvent.click(screen.getByRole("button",{name:"Suggest AI edit"}));
  await screen.findByRole("button",{name:"Apply suggested edit"});
  expect(JSON.parse((screen.getByLabelText("Drawing actions JSON") as HTMLTextAreaElement).value)[0].elements[0].color).toBeUndefined();
  fireEvent.click(screen.getByRole("button",{name:"Apply suggested edit"}));
  expect(JSON.parse((screen.getByLabelText("Drawing actions JSON") as HTMLTextAreaElement).value)[0].elements[0].color).toBe("green");
  expect(screen.getByRole("button",{name:"Approve visual revision"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Save local draft"}));
  expect(calls).toEqual(["start","edit"]);
  fireEvent.click(screen.getByRole("button",{name:"Validate draft"}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Approve visual revision"})).toBeEnabled());
  fireEvent.click(screen.getByRole("button",{name:"Approve visual revision"}));
  await screen.findByText(/Approved new visual revision/);
  expect(calls).toEqual(["start","edit","validate","approve"]);
});
