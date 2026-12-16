import core from "@/data/grade12/unit1-core.json";
import {unit1Keys} from "@/data/grade12/unit1-support";
import {textbookUnits,type TextbookUnitNumber} from "@/data/grade12/textbookUnits";
import type {TextbookExercise} from "@/data/grade12/unit2";
import type {PracticeSkill} from "@/lib/practice";
import type {StudentPracticeItem} from "@/lib/student-practice-bank";
export const unitExamSections:Record<PracticeSkill,readonly string[]>={reading:["I","II","IV-A","IV-B","V","VI"],vocabulary:["I","II"],grammar:["II","III"],writing:["VIII","IX"],listening:[],speaking:["VII"]};
export type UnitExerciseGroup={id:string;instruction:string;section?:string;items:StudentPracticeItem[]};
export function grade12UnitGroups(unit:number,skill:PracticeSkill):UnitExerciseGroup[]{
 const groups:TextbookExercise[]=unit===1?(skill==="reading"||skill==="vocabulary"||skill==="grammar"?core[skill].map(g=>({instruction:g.instruction,items:g.questions.map((text,i)=>({text,answer:unit1Keys[skill+":"+(/^([A-Z])\./.exec(g.instruction)?.[1]??"")]?.[i]}))})):[]):textbookUnits[unit as TextbookUnitNumber]?.exercises[skill]??[];
 const passage=unit===1?core.paragraphs.join("\n\n"):textbookUnits[unit as TextbookUnitNumber]?.reading.join("\n\n")??"";
 return groups.flatMap((g,i)=>{
  const instruction=g.instruction;
  // Keep dependent exercises out until their reference material is available.
  if(/\b(?:column|table|diagram|picture|exercise [a-z]|listen to)\b/i.test(instruction)&&!g.reference&&!/complete each sentence.*exercise [a-z]/i.test(instruction))return [];
  if(skill==="listening")return [];
  let section:string|undefined;
  if(skill==="reading"){if(/full.sentence|answer.*question/i.test(instruction))section="IV-B";else if(/complete.*sentence|fill.*blank/i.test(instruction))section="I";}
  if(skill==="vocabulary"&&/complete.*sentence|fill.*blank/i.test(instruction))section="I";
  if(skill==="grammar"&&/rewrite|join|combine|transform|rephrase/i.test(instruction))section="III";
  if((skill==="grammar"||skill==="vocabulary")&&g.items.every(q=>q.choices?.length))section="II";
  if(skill==="writing"){if(/letter|email/i.test(instruction))section="VIII";else if(/essay/i.test(instruction))section="IX";}
  const items=g.items.flatMap((q,j)=>{
   if(!q.text.trim())return [];
   const reviewOnly=skill==="writing"||skill==="speaking"||!q.answer?.trim();
   const id="unit-practice:12:"+unit+":"+skill+":"+i+":"+j;
   return [{id,topic:skill,text:q.text,answer:q.answer??"",options:q.choices?[...q.choices]:undefined,instruction,context:g.reference||(skill==="reading"?passage:undefined),hint:"",category:skill,source:"Grade 12 · Unit "+unit+" · Textbook",reviewOnly}];
  });
  return items.length?[{id:String(i),instruction,section,items}]:[];
 });
}
