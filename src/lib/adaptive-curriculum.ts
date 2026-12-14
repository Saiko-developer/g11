import {grade12Units,grade12SkillTopics} from "@/data/grade12/syllabus";
import {curriculumGroups,objectiveStatus,type StudyTask,type StudyEvidence} from "./personal-learning-engine";
import type {TopicItem} from "./past-papers/topic-bank";
import type {Profile} from "./personal-study-profile";
export const skillOrder=["vocabulary","reading","grammar","listening","speaking","writing"] as const;
export type CurriculumSkill=typeof skillOrder[number];
export type CurriculumChoice={id:string;unit:number;skill:CurriculumSkill;sections:string[];task?:StudyTask;sequence?:number;objectiveId?:string;reason?:string;planner?:string};
const mapping:Record<CurriculumSkill,string[]>={vocabulary:["I","II"],reading:["IV-B","V","VI"],grammar:["III","II"],listening:[],speaking:["VII"],writing:["VIII","IX"]};
type Completion={data:unknown};
export function curriculumPath(bank:TopicItem[],evidence:StudyEvidence[],completions:Completion[],day:string,profile:Profile){
 const groups=curriculumGroups(bank);
 return grade12Units.flatMap(u=>skillOrder.flatMap(skill=>{
  const matching=groups.filter(g=>g.unit===u.number&&g.skill===skill);
  const reviewed=completions.some(r=>{const d=r.data as {grade?:number;unit?:number;skill?:string};return d?.grade===12&&d.unit===u.number&&d.skill===skill;});
  const focus=[...profile.weak,...profile.focus].some(s=>s.toLowerCase()===skill);
  const make=(g?:typeof groups[number])=>{
   const objectiveId=g?g.key:u.number+":"+skill;
   const status=g?objectiveStatus(g.items,evidence,day):null;
   const state=status?.proficient?"proficient":status?.assessed?"needs-practice":!g&&reviewed?"reviewed":"not-assessed";
   const seen=new Set(evidence.map(e=>e.question));
   const ordered=g?[...g.items].sort((a,b)=>Number(seen.has(a.id))-Number(seen.has(b.id))):[];
   const example=ordered.pop(),guided=ordered.pop();
   const questions=example&&guided?[example,guided,...ordered].slice(0,focus?12:8):[];
   const task=g&&questions.length>=4?{id:"",unit:u.number,skill:g.skill,title:g.title,minutes:0,questions}:undefined;
   return {objectiveId,unit:u.number,skill,title:g?.title??grade12SkillTopics[u.number][skill],sections:mapping[skill],task,state,due:status?.due??false,focus,assessed:status?.assessed??0,matched:status?.matched??0};
  };
  return matching.length?matching.map(make):[make()];
 }));
}
export type CurriculumObjective=ReturnType<typeof curriculumPath>[number];
export function nextObjectives(path:CurriculumObjective[],excluded:Set<string>){
 const available=path.filter(o=>!excluded.has(o.objectiveId));
 const unfinished=path.filter(o=>o.state!=="proficient"&&o.state!=="reviewed");
 const unit=unfinished[0]?.unit;
 const current=unfinished.filter(o=>o.unit===unit&&!excluded.has(o.objectiveId));
 const reviews=available.filter(o=>o.due);
 // Preserve curriculum order while allowing targeted remediation or revision.
 const shortlist=[...current.slice(0,6),...reviews.slice(0,2)];
 return shortlist.length?shortlist:unfinished.length?unfinished.filter(o=>o.unit===unit).slice(0,6):available.slice(0,6);
}
export function materializeChoice(objective:CurriculumObjective,day:string,sequence:number,sections:string[],reason:string,planner:string):CurriculumChoice{
 const id=day+":path:"+sequence+":"+objective.unit+":"+objective.skill+":"+encodeURIComponent(objective.objectiveId).slice(0,100);
 return {id,unit:objective.unit,skill:objective.skill,objectiveId:objective.objectiveId,sections:sections.filter(s=>objective.sections.includes(s)).slice(0,2),task:objective.task?{...objective.task,id}:undefined,sequence,reason,planner};
}
