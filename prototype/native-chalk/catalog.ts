import core from "../../src/data/grade12/unit1-core.json";
import { modals } from "../../src/data/grade12/unit1-reference";
import { unit1Sections } from "../../src/data/grade12/unit1";

export type Lesson = {id:string; section:"Grammar"|"Writing"; title:string; source:string; exercise:boolean};
const writing = unit1Sections.find(s=>s.id==="writing")!.text;
const split = writing.indexOf("B. Read");
export const lessons: Lesson[] = [
  ...modals.map(s=>({id:"grade12-unit1-"+s.word.toLowerCase(),section:"Grammar" as const,title:s.word,
    source:JSON.stringify({topic:"Modal auxiliaries: can, should, must",explanation:s.uses,examples:s.uses.map(([meaning,en])=>({meaning,en})),negative:s.negative}),exercise:false})),
  ...core.grammar[0].questions.map((q,i)=>({id:"grammar-a-"+(i+1),section:"Grammar" as const,title:"Exercise A · "+(i+1),source:core.grammar[0].instruction+"\n"+(i+1)+". "+q,exercise:true})),
  {id:"grammar-b",section:"Grammar",title:"Exercise B",source:core.grammar[1].instruction,exercise:true},
  {id:"writing-a",section:"Writing",title:"A · Interview manners",source:writing.slice(0,split).trim(),exercise:true},
  {id:"writing-b",section:"Writing",title:"B · Reply to a letter",source:writing.slice(split),exercise:true},
];
