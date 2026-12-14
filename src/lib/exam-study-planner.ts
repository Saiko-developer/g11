import { practiceCategories, questionCategory } from "@/lib/past-papers/student-ui";
import type { MemoryRow } from "@/lib/shared-learning-memory";
import type { StudyEvidence } from "@/lib/personal-learning-engine";
export const examSections=practiceCategories;
export const examGuidance:Record<string,string>={
 I:"Read the sentence, identify the required word class, then use the initial letter and meaning to choose the word. Check spelling.",
 II:"Read the entire sentence, eliminate choices that do not fit the grammar or meaning, and reread with your chosen answer.",
 III:"Identify the requested grammar rule, mark the subject and verb, transform the sentence without changing its meaning, and check tense.",
 "IV-A":"Read and understand the poem first. Recall the missing word from the surrounding lines, then check exact wording.",
 "IV-B":"Identify what the question asks, locate evidence in the textbook, and form a complete answer in your own words.",
 V:"Read the given textbook passage, locate the relevant information, and match the answer to the instruction.",
 VI:"Read the questions and unfamiliar passage, find evidence, and use context to infer meaning. Do not invent information.",
 VII:"Identify the situation and speaker's intention. Choose a response that fits both the previous and following lines.",
 VIII:"Identify the recipient, purpose and required points. Plan the appropriate greeting, paragraphs and closing before writing.",
 IX:"Analyse the topic, brainstorm relevant ideas, outline introduction, body and conclusion, then write and revise your own essay."
};
export function examCoverage(attempts:MemoryRow[],guided:StudyEvidence[],day:string){
 const stats=examSections.map(s=>({...s,attempted:0,matched:0,lastDay:"",needsReview:false}));
 const byId=new Map(stats.map(s=>[s.id,s]));
 const localCategory=(key:string)=>key.startsWith("poem:")?"IV-A":key.startsWith("study-vocab:")?"I":/^source-v2:\d+:\d+:grammar:/.test(key)?"III":/^source-v2:12:\d+:reading:/.test(key)?"IV-B":"";
 const seen=new Set<string>();
 function add(section:string,key:string,correct:boolean,date:string,graded=true){
  const s=byId.get(section);if(!s)return;
  if(date>s.lastDay)s.lastDay=date;
  if(!graded||seen.has(section+":"+key))return;
  seen.add(section+":"+key);s.attempted++;if(correct)s.matched++;
 }
 for(const row of [...attempts].sort((a,b)=>b.updatedAt-a.updatedAt)){
  const a=row.data as {grade?:number;skill?:string;scope?:string;question?:string;correct?:boolean}|undefined;
  if(a?.grade!==12||typeof a.question!=="string"||typeof a.correct!=="boolean"||!Number.isFinite(row.updatedAt))continue;
  let section=localCategory(a.question);
  if(a.skill==="past-paper"){try{section=questionCategory(String(JSON.parse(a.question)[0]));}catch{section="";}}
  // Writing and self-review cannot be interpreted as an automatically scored failure.
  add(section,a.skill==="past-paper"?(a.scope??"")+a.question:a.question,a.correct,new Date(row.updatedAt).toISOString().slice(0,10),!["VIII","IX"].includes(section));
 }
 for(const e of [...guided].reverse())if(!e.assisted)add(localCategory(e.question),e.question,e.matched,e.day);
 return stats.map(s=>({...s,needsReview:s.attempted>0&&s.matched/s.attempted<0.7,age:s.lastDay?Math.max(0,Math.floor((Date.parse(day)-Date.parse(s.lastDay))/86400000)):null}));
}
export function examPlan(stats:ReturnType<typeof examCoverage>,day:string){
 // Two rotating slots cover all ten sections every five days, plus one adaptive slot.
 // Calendar rotation is independent of grades and never eliminates a strong section.
 const index=Math.floor(Date.parse(day)/86400000);
 const offset=((index%5)+5)%5*2;
 const rotation=[stats[offset],stats[offset+1]].filter(Boolean);
 const extra=stats.filter(s=>!rotation.some(r=>r.id===s.id)).sort((a,b)=>
 Number(b.needsReview)-Number(a.needsReview)||(b.age??999)-(a.age??999)||a.id.localeCompare(b.id))[0];
 return [...rotation,...(extra?[extra]:[])];
}
