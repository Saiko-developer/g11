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
  it("maps archived reading narration to bilingual phrases with unique cues and full manual source",()=>{
    const narration=archivedReading[2].text;
    const {result}=plan("reading",narration);
    expect(result?.paragraph).toBe(1);
    expect(result?.pages.some(p=>p.elements.some(e=>e.type==="arrow"))).toBe(true);
    expect(result?.pages.flatMap(p=>p.elements).some(e=>e.type==="text"&&/[\u1000-\u109f]/u.test(e.text))).toBe(true);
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
