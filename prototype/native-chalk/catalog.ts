import core from "../../src/data/grade12/unit1-core.json";
import { unit1Grammar } from "../../src/data/grade12/unit1-grammar";
import { grade12Unit1Lessons } from "../../src/data/classroom/grade12-unit1";
import { unit1Sections } from "../../src/data/grade12/unit1";

export type Lesson = {id:string; section:"Grammar"|"Writing"; title:string; source:string; style:string; exercise:boolean};
const writing = unit1Sections.find(s=>s.id==="writing")!.text;
const split = writing.indexOf("B. Read");
export const lessons: Lesson[] = [
  ...unit1Grammar.sections.map(s=>({id:s.id,section:"Grammar" as const,title:s.titleEn,
    source:JSON.stringify({topic:unit1Grammar.topicEn, explanation:s.text, examples:s.oral.note.examples}),
    style:s.oral.scriptMy,exercise:false})),
  ...core.grammar[0].questions.map((q,i)=>({id:"grammar-a-"+(i+1),section:"Grammar" as const,title:"Exercise A · "+(i+1),source:core.grammar[0].instruction+"\n"+(i+1)+". "+q,style:unit1Grammar.sections[0].oral.scriptMy,exercise:true})),
  {id:"grammar-b",section:"Grammar",title:"Exercise B",source:core.grammar[1].instruction,style:unit1Grammar.sections[0].oral.scriptMy,exercise:true},
  {id:"writing-a",section:"Writing",title:"A · Interview manners",source:writing.slice(0,split).trim(),style:grade12Unit1Lessons.writing.segments[0].explanation,exercise:true},
  {id:"writing-b",section:"Writing",title:"B · Reply to a letter",source:writing.slice(split),style:grade12Unit1Lessons.writing.segments[3].reasoning,exercise:true},
];
