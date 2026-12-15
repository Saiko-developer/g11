import {sectionOneItem} from "./section-one-format";
import type {StudentPracticeItem} from "@/lib/student-practice-bank";
export type Origin={kind:"textbook"|"today"|"past";key:string;questionId:string;paperId?:string;revision?:number;sectionKey?:string;number?:string};
export type Candidate={item:StudentPracticeItem;origin:Origin;answer?:string;checked?:boolean};
export type CombinedQuestion=Candidate&{origins:Origin[]};
const normalize=(v:string)=>v.normalize("NFKC").toLowerCase().replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/^\s*\d+[.)]\s+/,"").replace(/\s+/g," ").trim().replace(/[.!?]+$/,"");
export function combineUnitQuestions(section:string,candidates:Candidate[]):CombinedQuestion[]{
 const map=new Map<string,CombinedQuestion>();
 for(const candidate of candidates){
  const item=section==="I"?sectionOneItem(candidate.item):candidate.item;if(!item)continue;const c={...candidate,item};
  // Passage questions may have identical prompts but different source passages.
  const context=section==="V"||section==="VII"?normalize(c.item.context??""):"";
  const fingerprint=JSON.stringify([section,normalize(c.item.text),context,section==="III"?normalize(c.item.instruction):"",section==="II"?(c.item.options??[]).map(normalize).sort():[]]);
  const prev=map.get(fingerprint);
  if(!prev){map.set(fingerprint,{...c,origins:[c.origin]});continue;}
  if(!prev.origins.some(o=>o.kind===c.origin.kind&&o.key===c.origin.key&&o.questionId===c.origin.questionId))prev.origins.push(c.origin);
  if(c.checked&&!prev.checked){prev.checked=true;prev.answer=c.answer;}else if(!prev.answer&&c.answer)prev.answer=c.answer;
 }
 return [...map.values()];
}
