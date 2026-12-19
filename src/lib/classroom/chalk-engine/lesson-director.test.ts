import { describe,it,expect } from "vitest";
import { localDirectorDraft,directorIssues } from "./lesson-director";
import archived from "@/data/classroom/grade12-unit1-reading-split-scripts.json";
import {grade12Unit1Lessons} from "@/data/classroom/grade12-unit1";
import { cueFraction, visualTimeline, visibleAt } from "../chalk-timeline";
const support={title:"Good Manners",notes:[],focus:[],formulas:[]};
describe("Intelligent Lesson Director",()=>{
  it.each([2,3,4,5])("uses exact archived recording %i and one persistent sentence",i=>{
    const original=archived[i].text;
    const draft=localDirectorDraft("reading","clip-"+i,original,support)!;
    expect(draft).not.toBeNull();
    expect(draft.narration).toBe(original);
    expect(draft.pages).toHaveLength(1);
    const page=draft.pages[0];
    const source=page.elements.filter(e=>e.type==="text"&&e.id.startsWith("sentence-")).map(e=>e.type==="text"?e.text:"").join(" ");
    expect(source).toContain(i<4?"Thus, manners can be good or bad, polite or impolite.":"For example, in our Myanmar culture and society, at mealtimes, it is bad manners for a junior to start eating before a senior does.");
    expect(directorIssues(draft,"reading",original,"whiteboard")).toEqual([]);
    const timed=page.elements.filter(e=>e.cue);
    expect(timed.length).toBeGreaterThan(0);
    for(const e of timed)expect(cueFraction(original,e.cue)).not.toBeNull();
    if(i===3||i===5){
      const timeline=visualTimeline(page.elements.map(el=>({el,anchors:[el.cue]})),original,100);
      const last=timeline.at(-1)!;
      expect(last.start).toBeGreaterThan(10);
      expect(visibleAt(timeline,0).find(v=>v.item===last.item)?.visible).toBe(false);
      expect(visibleAt(timeline,100).find(v=>v.item===last.item)?.visible).toBe(true);
      expect(visibleAt(timeline,0).find(v=>v.item===last.item)?.visible).toBe(false);
    }
    expect(page.elements.some(e=>e.type==="icon"||e.type==="sketch")).toBe(false);
  });
  it("plans the three archived Grammar recordings and writing without changing narration",()=>{
    for(const clip of grade12Unit1Lessons.grammar.existingAudio!){
      const draft=localDirectorDraft("grammar","grammar",clip.text,support)!;
      expect(draft).not.toBeNull();
      expect(draft.narration).toBe(clip.text);
      expect(directorIssues(draft,"grammar",clip.text,"whiteboard")).toEqual([]);
    }
    const narration="အဝတ်အစား ကို စဉ်းစားပါ။ အပြုအမူ နဲ့ ကြိုတင်ပြင်ဆင် ဖို့ စဉ်းစားပါ။";
    const draft=localDirectorDraft("writing","writing",narration,support)!;
    expect(draft).not.toBeNull();
    expect(draft.narration).toBe(narration);
    expect(directorIssues(draft,"writing",narration,"whiteboard")).toEqual([]);
  });
  it("rejects altered narration in whiteboard-only mode and changed source in complete mode",()=>{
    const original=archived[2].text,draft=localDirectorDraft("reading","clip",original,support)!;
    expect(directorIssues({...draft,narration:"altered"},"reading",original,"whiteboard")).not.toEqual([]);
    expect(directorIssues({...draft,narration:"wrong sentence"},"reading",original,"complete")).not.toEqual([]);
  });
});

import archivedBoards from "@/data/classroom/grade12-unit1-reading-split-board-drafts.json";
import type { Grade12BoardSupport } from "../grade12-board";
it.each([[22,"A",7],[23,"B",7],[24,"C",10]] as const)("preserves all distinct comprehension questions for archived clip %i", (number,letter,count)=>{
  const script=archived[number-1].text;
  const s=(archivedBoards as Record<string,{support:Grade12BoardSupport}>)[String(number)].support;
  const candidate=localDirectorDraft("reading","comprehension",script,s);
  expect(candidate?.pages.map(p=>p.title)).toEqual(Array.from({length:count},(_,i)=>"Exercise "+letter+" · Question "+(i+1)));
  expect(candidate?.narration).toBe(script);
});
it("plans every bundled Unit 1 Writing explanation without showing a model answer",()=>{
  for(const segment of grade12Unit1Lessons.writing.segments){
    const script=segment.explanation+" "+segment.reasoning;
    const draft=localDirectorDraft("writing","writing",script,support);
    expect(draft,segment.id).not.toBeNull();
    expect(draft!.pages.flatMap(p=>p.elements).some(e=>e.type==="text"&&e.text===segment.english)).toBe(false);
  }
});

it("plans the archived Unit 1 Reading lesson with reviewed support",()=>{
  const misses:number[]=[];
  for(const [i,c] of archived.entries()){
    const s=(archivedBoards as Record<string,{support:Grade12BoardSupport}>)[String(i+1)]?.support??support;
    const draft=localDirectorDraft("reading","clip-"+(i+1),c.text,s);
    if(!draft)misses.push(i+1);
    else expect(draft.narration).toBe(c.text);
  }
  expect(misses).toEqual([]);
});
