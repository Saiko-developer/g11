import type { TopicItem } from "@/lib/past-papers/topic-bank";
import type { StudyEvidence, StudySkill } from "@/lib/personal-learning-engine";
import { studyUnit, studyDay } from "@/lib/personal-learning-engine";
import { questionCategory } from "@/lib/past-papers/student-ui";

export type MemoryRow={id:string;updatedAt:number;data:unknown};
export type LearningSummary={grade:number;unit:number;skill:string;completed:boolean;attempted:number;matched:number};
type Attempt={grade:number;unit:number;skill:string;scope:string;question:string;answer:string;correct:boolean};
function attempt(data:unknown):data is Attempt{
 const a=data as Attempt|undefined;
 return !!a&&[10,11,12].includes(a.grade)&&Number.isInteger(a.unit)&&typeof a.skill==="string"&&typeof a.scope==="string"&&typeof a.question==="string"&&typeof a.answer==="string"&&typeof a.correct==="boolean";
}
export function mergeLearningEvidence(bank:TopicItem[],guided:StudyEvidence[],attempts:MemoryRow[]):StudyEvidence[]{
 const byId=new Map(bank.map(q=>[q.id,q]));
 const external=attempts.flatMap(row=>{
  if(!attempt(row.data))return [];
  const a=row.data,q=byId.get(a.question);
  // Only exact catalog question identities can contribute to objective mastery.
  // Other lessons and exams contribute separately to coverage and analysis.
  if(a.grade!==12||!q||studyUnit(q)<1||!["reading","grammar","vocabulary"].includes(q.category)||!Number.isFinite(row.updatedAt))return [];
  return [{type:"study-evidence" as const,grade:12 as const,day:studyDay(new Date(row.updatedAt)),session:"external:"+row.id,question:q.id,skill:q.category as StudySkill,unit:studyUnit(q),matched:a.correct,assisted:true,answer:a.answer}];
 });
 // Existing practice does not record hint usage or first-attempt correctness.
 // Never upgrade its records into independent mastery evidence.
 return [...external,...guided];
}
export function learningSummary(attempts:MemoryRow[],completions:MemoryRow[]):LearningSummary[]{
 const groups=new Map<string,LearningSummary>();
 function row(grade:number,unit:number,skill:string){
  const key=[grade,unit,skill].join(":");
  let entry=groups.get(key);
  if(!entry){entry={grade,unit,skill,completed:false,attempted:0,matched:0};groups.set(key,entry);}
  return entry;
 }
 for(const {data} of completions){
  const c=data as {grade:number;unit:number;skill:string}|undefined;
  if(c&&[10,11,12].includes(c.grade)&&Number.isInteger(c.unit)&&typeof c.skill==="string")row(c.grade,c.unit,c.skill).completed=true;
 }
 for(const {data} of attempts){
  if(!attempt(data))continue;
  const a=data;
  // Past-paper records use unit 1 as a storage placeholder, not an actual unit.
  let skill=a.skill,unit=a.unit;
  if(skill==="past-paper"){unit=0;try{const key=JSON.parse(a.question);skill="Exam "+(questionCategory(String(key[0]))||"other");}catch{skill="Exam other";}}
  else if(skill==="practice"){const match=/^source-v2:(10|11|12):(\d+):(grammar|reading|vocabulary):/.exec(a.question);if(match){unit=Number(match[2]);skill=match[3];}else if(a.question.startsWith("poem:")){skill="poetry";unit=0;}else unit=0;}
  const entry=row(a.grade,unit,skill);entry.attempted++;if(a.correct)entry.matched++;
 }
 return [...groups.values()].sort((a,b)=>a.grade-b.grade||a.unit-b.unit||a.skill.localeCompare(b.skill));
}
