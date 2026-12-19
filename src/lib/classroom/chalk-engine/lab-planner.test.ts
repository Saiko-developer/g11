import { describe, expect, it } from "vitest";
import { buildGrade12BoardLesson } from "../grade12-board-lesson";
import type { Grade12BoardSupport } from "../grade12-board";
import { planTeachingLab, labParagraphPages } from "./lab-planner";
import { parseClassroomFollowup } from "./lesson";
import { cueFraction } from "../chalk-timeline";
import archivedReading from "@/data/classroom/grade12-unit1-reading-split-scripts.json";

const base:Grade12BoardSupport={title:"Teaching point",notes:["Reviewed point"],focus:[],formulas:[]};
function plan(skill:"reading"|"grammar"|"writing",narration:string,support=base,unit=1) {
  const lesson=buildGrade12BoardLesson(unit,skill,"Grade 12 teacher","unchanged",[{id:"clip-1",text:narration,support}]);
  return {lesson,result:planTeachingLab(lesson,0,narration,support)};
}
describe("Teaching Lab Grade 12 pilot",()=>{
  it("keeps original English and progressive meaning mark without a translation table",()=>{
    const narration=archivedReading[2].text;
    const {result}=plan("reading",narration);
    expect(result?.paragraph).toBe(1);
    expect(result?.pages).toHaveLength(1);
    expect(result?.pages.some(p=>p.elements.some(e=>e.type==="highlight"))).toBe(true);
    expect(result?.pages.flatMap(p=>p.elements).some(e=>e.type==="text"&&/[\u1000-\u109f]/u.test(e.text))).toBe(false);
    for(const p of result!.pages) for(const e of p.elements) if(e.cue)expect(cueFraction(narration,e.cue)).not.toBeNull();
    const source=labParagraphPages(1).flatMap(p=>p.elements).map(e=>e.type==="text"?e.text:"").join(" ").replace(/\s+/g," ");
    expect(source).toContain("Thus, manners can be good or bad, polite or impolite.");
  });
  it("builds reviewed grammar relations and never mutates the lesson",()=>{
    const script="Subject can base verb. He can lift that heavy box. The subject is He.";
    const support={...base,formulas:["Subject + can + base verb"],example:"He can lift that heavy box.",parts:[{text:"He",label:"subject"}]};
    const {lesson,result}=plan("grammar",script,support);
    expect(result?.pages.some(p=>p.title==="Grammar pattern")).toBe(true);
    expect(lesson.existingAudio?.[0].text).toBe(script);
    expect(planTeachingLab(lesson,0,"different narration",support)).toBeNull();
    expect(planTeachingLab(lesson,0,script)).toBeNull();
  });
  it("guides interview writing without supplying a final answer",()=>{
    const script="အဝတ်အစား ကို စဉ်းစားပါ။ အပြုအမူ နဲ့ ကြိုတင်ပြင်ဆင် ဖို့ စဉ်းစားပါ။";
    const {result}=plan("writing",script);
    expect(result?.pages.some(p=>p.title.includes("Brainstorm"))).toBe(true);
    const texts=result!.pages.flatMap(p=>p.elements).filter(e=>e.type==="text").map(e=>e.text);
    expect(texts).toContain("Your idea: _____");
    expect(plan("writing",script,base,2).result).toBeNull();
  });
  it("retains valid follow-up steps if provider drawing is malformed",()=>{
    const raw={title:"Why can?",steps:["Subject","Modal","Base verb"]};
    const repaired=parseClassroomFollowup(raw,[{type:"unknown"}]);
    expect(repaired.success).toBe(true);
    if(repaired.success)expect(repaired.data.elements).toBeUndefined();
    expect(parseClassroomFollowup({title:"Invalid",steps:[]},[]).success).toBe(false);
  });
});

import archivedBoards from "@/data/classroom/grade12-unit1-reading-split-board-drafts.json";
import { grade12Unit1Lessons } from "@/data/classroom/grade12-unit1";
import { unit1Grammar } from "@/data/grade12/unit1-grammar";
import { shapeOf } from "./shapes";
import { visualTimeline, visibleAt } from "../chalk-timeline";

describe("Unit 1 archived content coverage",()=>{
  it("renders every archived Reading clip using its exact narration and bundled support where available",()=>{
    for(const [i,entry] of archivedReading.entries()){
      const stored=(archivedBoards as Record<string,{support:Grade12BoardSupport}>)[String(i+1)];
      const support=stored?.support??{...base,title:entry.title};
      const {result}=plan("reading",entry.text,support);
      expect(result,"archive clip "+(i+1)).not.toBeNull();
      for(const p of result!.pages)for(const e of p.elements){
        const b=shapeOf(e,id=>p.elements.find(v=>v.id===id)).bbox;
        expect(b.x,"clip "+(i+1)).toBeGreaterThanOrEqual(0);
        expect(b.y).toBeGreaterThanOrEqual(0);
        expect(b.x+b.w).toBeLessThanOrEqual(1000);
        expect(b.y+b.h).toBeLessThanOrEqual(600);
        if(e.cue)expect(cueFraction(entry.text,e.cue)).not.toBeNull();
      }
    }
  });
  it.each([[22,"A",7],[23,"B",7],[24,"C",10]] as const)("shows each exercise %i/%s without direct answers",(clip,letter,count)=>{
    const narration=archivedReading[clip-1].text;
    const support=(archivedBoards as Record<string,{support:Grade12BoardSupport}>)[String(clip)].support;
    const {result}=plan("reading",narration,support);
    const questionPages=result!.pages.filter(p=>p.title.startsWith("Exercise "+letter+" · Question"));
    expect(questionPages.map(p=>p.title)).toEqual(Array.from({length:count},(_,i)=>`Exercise ${letter} · Question ${i+1}`));
    const first=questionPages[0];
    const timeline=visualTimeline(first.elements.map(el=>({el,anchors:[el.cue]})),narration,100);
    const at=cueFraction(narration,first.anchor!)!*100;
    expect(visibleAt(timeline,Math.max(0,at-2)).some(x=>x.visible&&x.item.el.id==="step-0")).toBe(false);
    expect(visibleAt(timeline,at+1).some(x=>x.visible&&x.item.el.id==="step-0")).toBe(true);
  });
  it("works with all three authentic bundled modal teaching scripts",()=>{
    for(const audio of grade12Unit1Lessons.grammar.existingAudio!){
      const src=unit1Grammar.sections[audio.segmentIndex];
      const support={...base,title:src.titleEn,formulas:[src.oral.note.formula],focus:[src.titleEn]};
      const {result}=plan("grammar",audio.text,support);
      expect(result,src.titleEn).not.toBeNull();
      expect(result!.pages.some(p=>p.title.includes("Grammar")||p.title.includes("Modal"))).toBe(true);
    }
  });
  it("plans the existing Unit 1 Writing teacher explanations without showing model replies",()=>{
    for(const segment of grade12Unit1Lessons.writing.segments){
      const narration=segment.explanation+" "+segment.reasoning;
      const {result}=plan("writing",narration,{...base,title:"Interview reply"});
      expect(result).not.toBeNull();
      expect(result!.pages.some(p=>/Brainstorm|guided planning/.test(p.title))).toBe(true);
      expect(result!.pages.flatMap(p=>p.elements).some(e=>e.type==="text"&&e.text===segment.english)).toBe(false);
    }
  });
});
