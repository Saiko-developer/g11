import {writingSetComplete} from "@/lib/writing-choice";
import {curriculumPath,type CurriculumChoice} from "@/lib/adaptive-curriculum";
import {studyBank,studyDay,studyEvidence} from "@/lib/personal-learning-engine";
import {mergeLearningEvidence,learningSummary,type MemoryRow} from "@/lib/shared-learning-memory";
import {initialProfile,latestProfile} from "@/lib/personal-study-profile";
import {todayExamKey,type TodayExamSaved} from "@/lib/today-exam-preparation";
import {grade12UnitGroups,unitExamSections} from "@/lib/unit-exam-practice";
import {studentPracticeItems,type StudentPracticeItem} from "@/lib/student-practice-bank";
import {combineUnitQuestions,type Candidate} from "@/lib/combined-unit-practice";
import type {PracticeSkill} from "@/lib/practice";
export const revisionSkills:PracticeSkill[]=["reading","vocabulary","grammar","writing","listening","speaking"];
const bank=studyBank();
export function completedRevisionUnits(grade:10|11|12,drafts:MemoryRow[],attempts:MemoryRow[],completions:MemoryRow[]){
 const summary=learningSummary(attempts,completions);
 const completed=new Set<number>();
 for(let u=1;u<=12;u++)if(revisionSkills.every(skill=>summary.some(s=>s.grade===grade&&s.unit===u&&s.skill===skill&&s.completed)))completed.add(u);
 if(grade===12){
  const evidence=mergeLearningEvidence(bank,studyEvidence(drafts),attempts);
  const path=curriculumPath(bank,evidence,completions,studyDay(),latestProfile(drafts)?.profile??initialProfile);
  for(const row of drafts){
   if(!row.id.startsWith("continuous-unit:v1:"))continue;
   const p=row.data as {unit:number;choices:CurriculumChoice[]}|undefined;
   if(!p||!Number.isInteger(p.unit)||p.unit<1||p.unit>12||!Array.isArray(p.choices)||!p.choices.length)continue;
   if(p.choices.every(c=>{
    const o=path.find(o=>o.objectiveId===c.objectiveId);
    const done=!!(o&&(o.state==="proficient"||o.state==="reviewed"))||!!(c.task&&c.task.questions.slice(1).every(q=>evidence.some(e=>e.session===c.task!.id&&e.question===q.id)));
    return done&&Array.isArray(c.sections)&&c.sections.every(section=>{const d=drafts.find(r=>r.id===todayExamKey(c.id,section))?.data as TodayExamSaved|undefined;return !!d?.items?.length&&writingSetComplete(d.items,d.checked??{},section);});
   }))completed.add(p.unit);
  }
 }
 return [...completed].sort((a,b)=>a-b);
}
export type RevisionQuestion={unit:number;units?:number[];skill:PracticeSkill;item:StudentPracticeItem;section?:string};
export function revisionPool(grade:10|11|12,units:number[],focus:PracticeSkill|"all",drafts:MemoryRow[]):RevisionQuestion[]{
 const result:RevisionQuestion[]=[];
 for(const unit of units){
  const seen=new Set<string>();
  for(const skill of focus==="all"?revisionSkills:[focus]){
   if(grade!==12){for(const item of studentPracticeItems(grade,unit,skill))result.push({unit,skill,item});continue;}
   for(const section of unitExamSections[skill]){
    const candidates:Candidate[]=[];
    for(const g of grade12UnitGroups(unit,skill).filter(g=>g.section===section))for(const item of g.items)candidates.push({item,origin:{kind:"textbook",key:g.id,questionId:item.id}});
    for(const row of drafts){if(!row.id.startsWith("today-exam:v1:"))continue;const d=row.data as TodayExamSaved|undefined;if(d?.units&&d.units.length>1||d?.unit!==unit||d.section!==section||!Array.isArray(d.items))continue;for(const item of d.items)candidates.push({item:{...item,reviewOnly:item.category==="writing"},origin:{kind:"today",key:row.id,questionId:item.id}});}
    for(const q of combineUnitQuestions(section,candidates)){if(seen.has(q.item.id))continue;seen.add(q.item.id);result.push({unit,skill,item:q.item});}
   }
  }
 }
 return result;
}
export function selectRevisionQuestions(pool:RevisionQuestion[],count:number){
 const groups=new Map<number,RevisionQuestion[]>();
 for(const q of pool){const group=groups.get(q.unit)??[];group.push(q);groups.set(q.unit,group);}
 for(const group of groups.values())for(let i=group.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[group[i],group[j]]=[group[j],group[i]];}
 const result:RevisionQuestion[]=[];
 while(result.length<count){let added=false;for(const group of groups.values()){const q=group.pop();if(q){result.push(q);added=true;}if(result.length===count)break;}if(!added)break;}
 return result;
}

export const mixedExamSections=["I","II","III","IV-A","IV-B","V","VI","VII","VIII","IX"] as const;
export const mixedExamCounts:Record<string,number>={"I":10,"II":10,"III":10,"IV-A":5,"IV-B":5,"V":10,"VI":10,"VII":10,"VIII":2,"IX":3};
export const examSkill:Record<string,PracticeSkill>={"I":"vocabulary","II":"vocabulary","III":"grammar","IV-A":"reading","IV-B":"reading","V":"reading","VI":"reading","VII":"speaking","VIII":"writing","IX":"writing"};
export function mixedExamPool(units:number[],section:string,drafts:MemoryRow[]):RevisionQuestion[]{
 const result:RevisionQuestion[]=[];
 for(const unit of units){
  const candidates:Candidate[]=[];
  if(["I","II","III","IV-B"].includes(section))for(const skill of revisionSkills)for(const g of grade12UnitGroups(unit,skill).filter(g=>g.section===section))for(const item of g.items)if(!item.reviewOnly)candidates.push({item,origin:{kind:"textbook",key:skill+":"+g.id,questionId:item.id}});
  for(const row of drafts){if(!row.id.startsWith("today-exam:v1:"))continue;const d=row.data as TodayExamSaved|undefined;if(d?.unit!==unit||(d.units?.length??0)>1||d.section!==section||!Array.isArray(d.items))continue;for(const item of d.items)candidates.push({item:{...item,reviewOnly:item.category==="writing"},origin:{kind:"today",key:row.id,questionId:item.id}});}
  for(const q of combineUnitQuestions(section,candidates))result.push({unit,skill:examSkill[section],section,item:q.item});
 }
 return result;
}
// Never split or mix structured passage, dialogue, or writing sets.
export function selectMixedExamSection(units:number[],section:string,drafts:MemoryRow[]):RevisionQuestion[]{
 const count=mixedExamCounts[section]??0;
 if(["V","VI","VII","VIII","IX","IV-A"].includes(section)){
  const sets=drafts.flatMap(row=>{const d=row.data as TodayExamSaved|undefined;
   if(!row.id.startsWith("today-exam:v1:")||!d||typeof d.unit!=="number"||!(d.units??[d.unit]).every(u=>units.includes(u))||d.section!==section||!Array.isArray(d.items)||d.items.length!==count)return [];
   if((section==="V"||section==="VI")&&(!d.items[0]?.context||d.items.some(q=>q.context!==d.items[0].context)))return [];
   if(section==="VII"&&(d.items.filter(q=>q.context&&q.options?.length).length!==5||d.items.filter(q=>!q.context&&q.options?.length).length!==5))return [];
   return [d];
  });
  const d=sets[Math.floor(Math.random()*sets.length)];
  return d?d.items.map(item=>({unit:d.units&&d.units.length>1?0:d.unit!,units:d.units,section,skill:examSkill[section],item:{...item,reviewOnly:item.category==="writing"}})):[];
 }
 const mixed=drafts.flatMap(row=>{const d=row.data as TodayExamSaved|undefined;return row.id.startsWith("today-exam:v1:")&&d?.units&&d.units.length>1&&d.units.every(u=>units.includes(u))&&d.section===section&&d.items?.length===count?[d]:[];});
 const d=mixed.at(-1);if(d)return d.items.map(item=>({unit:0,units:d.units,section,skill:examSkill[section],item:{...item,reviewOnly:item.category==="writing"}}));
 return selectRevisionQuestions(mixedExamPool(units,section,drafts),count);
}
