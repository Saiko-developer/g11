import { textbookTopicItems, type TopicItem } from "@/lib/past-papers/topic-bank";
import { textbookUnits } from "@/data/grade12/textbookUnits";
import { grade12SkillTopics } from "@/data/grade12/syllabus";
import { isAnswerMatch } from "@/lib/answerMatch";
import type { Profile } from "@/lib/personal-study-profile";

export type StudySkill = "grammar" | "vocabulary" | "reading";
export type StudyEvidence = { type:"study-evidence"; grade:12; day:string; session:string; question:string; skill:StudySkill; unit:number; matched:boolean; assisted:boolean; answer:string };
export type StudyTask = { id:string; unit:number; skill:StudySkill; title:string; minutes:number; questions:TopicItem[] };
export function studyDay(now=new Date()) {
  return new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:"Asia/Yangon"}).formatToParts(now).filter(p=>p.type!=="literal").map(p=>p.value).join("-");
}
export function studyBank():TopicItem[] {
  const base=textbookTopicItems().filter(q=>q.id.startsWith("source-v2:12:")&&(q.category==="grammar"||q.category==="reading"));
  for(const [n,u] of Object.entries(textbookUnits))for(const [i,g] of u.exercises.vocabulary.entries()){
    // Only a single blank with a single known word may be adapted to Section I.
    for(const [j,q] of g.items.entries()){
      const answer=q.answer?.trim()??"";
      if(!/^[A-Za-z]+$/.test(answer)||!/^.*_{3,}.*$/.test(q.text)||(q.text.match(/_{3,}/g)??[]).length!==1||!/fill|complete/i.test(g.instruction))continue;
      base.push({id:"study-vocab:"+n+":"+i+":"+j,category:"vocabulary",topic:grade12SkillTopics[Number(n)].vocabulary,text:q.text.replace(/_{3,}/,answer[0]+"_____"),answer,instruction:"Complete the sentence with the appropriate word. The initial letter is given.",source:"Grade 12 · Unit "+n+" · Textbook vocabulary (exam-format adaptation)",hint:"Read the whole sentence and identify the required word form."});
    }
  }
  return base;
}
export function studyUnit(q:TopicItem){return Number(/^(?:source-v2:12:|study-vocab:)(\d+):/.exec(q.id)?.[1]??0);}
export function studyMatch(q:TopicItem,answer:string){return [q.answer,...(q.alternatives??[])].some(key=>isAnswerMatch(answer,key));}
export function studyEvidence(rows:{data:unknown}[]):StudyEvidence[]{
  return rows.flatMap(({data})=>{const e=data as StudyEvidence;return e?.type==="study-evidence"&&e.grade===12&&["grammar","reading","vocabulary"].includes(e.skill)&&typeof e.matched==="boolean"&&typeof e.assisted==="boolean"&&typeof e.day==="string"&&typeof e.question==="string"?[e]:[];});
}
export function curriculumGroups(bank:TopicItem[]){
 const groups=new Map<string,TopicItem[]>();
 for(const q of bank){if(!studyUnit(q)||!["reading","vocabulary","grammar"].includes(q.category))continue;
 const key=studyUnit(q)+":"+q.category+":"+q.topic+":"+q.instruction;
 groups.set(key,[...(groups.get(key)??[]),q]);}
 return [...groups.entries()].filter(([,items])=>items.length>=4).map(([key,items])=>({key,items,unit:studyUnit(items[0]),skill:items[0].category as StudySkill,title:items[0].topic}));
}
export function objectiveStatus(items:TopicItem[],evidence:StudyEvidence[],day:string){
 const ids=new Set(items.map(q=>q.id));
 const rows=evidence.filter(e=>ids.has(e.question)&&!e.assisted&&e.day<=day);
 const latest=new Map<string,StudyEvidence>();
 for(const e of [...rows].sort((a,b)=>a.day.localeCompare(b.day)))latest.set(e.question,e);
 const matched=[...latest.values()].filter(e=>e.matched).length;
 const assessed=latest.size;
 const last=rows.map(e=>e.day).sort().at(-1);
 const age=last?Math.floor((Date.parse(day)-Date.parse(last))/86400000):0;
 const proficient=assessed>=Math.min(5,items.length-2)&&matched/assessed>=0.8;
 return {assessed,matched,proficient,due:proficient&&age>=3,status:proficient?"Provisional proficiency":assessed?"Needs practice":"Not assessed"};
}
export function buildStudyPlan(profile:Profile,bank:TopicItem[],evidence:StudyEvidence[],day:string):StudyTask[]{
 const skills:StudySkill[]=["reading","vocabulary","grammar"];
 const groups=curriculumGroups(bank).map(g=>({...g,...objectiveStatus(g.items,evidence,day)}));
 const current=groups.filter(g=>!g.proficient).reduce((n,g)=>Math.min(n,g.unit),13);
 const selected:typeof groups=[];
 for(const skill of skills){
 const candidates=groups.filter(g=>g.skill===skill&&!g.proficient);
 const next=candidates.find(g=>g.unit===current)??candidates[0];
 if(next)selected.push(next);
 }
 const review=groups.find(g=>g.due&&!selected.some(s=>s.key===g.key));
 if(review)selected.unshift(review);
 if(!selected.length){const g=groups[Number(day.slice(-2))%Math.max(1,groups.length)];if(g)selected.push(g);}
 const focus=(skill:StudySkill)=>profile.weak.some(x=>x.toLowerCase()===skill)||profile.focus.some(x=>x.toLowerCase()===skill);
 return selected.map((g,i)=>{
 const independent=evidence.filter(e=>!e.assisted);
 const seen=new Set(evidence.map(e=>e.question));
 const latest=new Map(independent.map(e=>[e.question,e]));
 const external=new Map(evidence.filter(e=>e.session.startsWith("external:")).map(e=>[e.question,e]));
 const rank=(q:TopicItem)=>latest.get(q.id)?.matched?3:latest.has(q.id)?0:external.get(q.id)?.matched===false?0:seen.has(q.id)?2:1;
 const ordered=[...g.items].sort((a,b)=>rank(a)-rank(b));
 // Use already seen material for worked examples and guidance if possible.
 // Reserve fresh items for independent assessment rather than showing their answers first.
 const example=ordered.find(q=>seen.has(q.id))??ordered[ordered.length-1];
 const remainder=ordered.filter(q=>q.id!==example.id);
 const guided=remainder.find(q=>seen.has(q.id))??remainder[remainder.length-1];
 const questions=[example,guided,...remainder.filter(q=>q.id!==guided.id)].slice(0,focus(g.skill)?12:10);
 return {id:day+":curriculum:"+i+":"+g.skill+":"+g.unit,unit:g.unit,skill:g.skill,title:g.title,minutes:0,questions};
 });
}
export function assessmentPool(bank:TopicItem[],evidence:StudyEvidence[],start:string,end:string){
  const practiced=evidence.filter(e=>e.day>=start&&e.day<=end);
  const byId=new Map(bank.map(q=>[q.id,q]));
  const learned=new Set(practiced.filter(e=>!e.assisted).flatMap(e=>{const q=byId.get(e.question);return q?[q.category+":"+studyUnit(q)+":"+q.topic+":"+q.instruction]:[];}));
  const seen=new Set(evidence.map(e=>e.question));
  return bank.filter(q=>learned.has(q.category+":"+studyUnit(q)+":"+q.topic+":"+q.instruction)&&!seen.has(q.id));
}

/** Interleave learned objectives instead of letting one large question group dominate a checkpoint. */
export function balancedCheckpoint(pool:TopicItem[],limit:number){
 const groups=new Map<string,TopicItem[]>();
 for(const q of pool){const key=q.category+":"+studyUnit(q)+":"+q.topic;groups.set(key,[...(groups.get(key)??[]),q]);}
 const result:TopicItem[]=[];
 const queues=[...groups.values()];
 while(result.length<limit&&queues.some(q=>q.length)){
  for(const queue of queues){const next=queue.shift();if(next)result.push(next);if(result.length>=limit)break;}
 }
 return result;
}
export function unitCheckpointPool(bank:TopicItem[],evidence:StudyEvidence[],unit:number,day:string){
 const groups=curriculumGroups(bank).filter(g=>g.unit===unit);
 if(!groups.length||groups.some(g=>!objectiveStatus(g.items,evidence,day).proficient))return [];
 return balancedCheckpoint(assessmentPool(bank,evidence,"2000-01-01",day).filter(q=>studyUnit(q)===unit),15);
}
