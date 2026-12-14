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
export function buildStudyPlan(profile:Profile,bank:TopicItem[],evidence:StudyEvidence[],day:string):StudyTask[]{
  const skills:StudySkill[]=["grammar","vocabulary","reading"];
  const prior=evidence.filter(e=>e.day<day&&!e.assisted);
  const priority=(skill:StudySkill)=>{
    const attempts=prior.filter(e=>e.skill===skill);
    return (profile.weak.some(x=>x.toLowerCase()===skill)?2:0)+(profile.focus.some(x=>x.toLowerCase()===skill)?1:0)+(attempts.length?3*attempts.filter(e=>!e.matched).length/attempts.length:0);
  };
  const offset=Number(day.replace(/-/g,""))%3;
  const ordered=[...skills.slice(offset),...skills.slice(0,offset)].sort((a,b)=>priority(b)-priority(a));
  const count=Math.min(3,Math.max(1,Math.floor(profile.minutes/15)));
  const selected=count===1?[skills[offset]]:count===2?[ordered[0],...skills.slice(offset).concat(skills.slice(0,offset)).filter(s=>s!==ordered[0]).slice(0,1)]:ordered;
  const tasks:StudyTask[]=[];
  for(const skill of selected){
    const groups=new Map<string,TopicItem[]>();
    for(const q of bank.filter(q=>q.category===skill&&studyUnit(q)>0)){
      const k=studyUnit(q)+":"+q.topic+":"+q.instruction;
      groups.set(k,[...(groups.get(k)??[]),q]);
    }
    const candidates=[...groups.values()].filter(q=>q.length>=4).sort((a,b)=>studyUnit(a[0])-studyUnit(b[0]));
    const group=candidates.find(items=>items.filter(q=>prior.some(e=>e.question===q.id&&e.matched)).length<Math.min(5,items.length))??candidates[0];
    if(!group)continue;
    const unit=studyUnit(group[0]);
    const questions=[...group].sort((a,b)=>Number(prior.some(e=>e.question===a.id&&e.matched))-Number(prior.some(e=>e.question===b.id&&e.matched))).slice(0,Math.min(10,Math.max(4,Math.floor(profile.minutes/selected.length/3))));
    tasks.push({id:day+":"+skill+":"+unit,unit,skill,title:group[0].topic,minutes:Math.floor(profile.minutes/selected.length),questions});
  }
  return tasks;
}
export function assessmentPool(bank:TopicItem[],evidence:StudyEvidence[],start:string,end:string){
  const practiced=evidence.filter(e=>e.day>=start&&e.day<=end);
  const byId=new Map(bank.map(q=>[q.id,q]));
  const learned=new Set(practiced.filter(e=>!e.assisted).flatMap(e=>{const q=byId.get(e.question);return q?[q.category+":"+studyUnit(q)+":"+q.topic+":"+q.instruction]:[];}));
  const seen=new Set(evidence.map(e=>e.question));
  return bank.filter(q=>learned.has(q.category+":"+studyUnit(q)+":"+q.topic+":"+q.instruction)&&!seen.has(q.id));
}
