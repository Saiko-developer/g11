import {grade12ExamSource} from "../grade12ExamSource.server";
import {textbookPoems} from "@/data/grade12/poems";
import {grade12Reviews,grade12SkillTopics} from "@/data/grade12/syllabus";
import {isTextbookQuestion,rankedReadings} from "./context";
export function textbookContext(sectionKey:string,questions:{number:string;text:string}[]){
 if(!isTextbookQuestion(sectionKey))return [];
 const corpus=grade12ExamSource(Array.from({length:12},(_,i)=>i+1));
 const result:{source:string;text:string}[]=[];
 if(/^\s*IV(?=$|[\s.:(\[])/i.test(sectionKey)){
 for(const p of corpus.poems)result.push({source:"Grade 12 poem: "+p.title,text:p.lines.join("\n")});
 for(const [i,p] of textbookPoems.entries())if(!p.stanzas)result.push({source:"Grade 12 poem study notes (not original verse): "+grade12Reviews[i].poem,text:[p.overview?.[0],...p.questions.map(q=>[q[0],q[2]].filter(Boolean).join(" — "))].filter(Boolean).join("\n")});
 }
 const units=new Set<number>();
 if(!/^\s*IV\s*[.:(\s]*A\b/i.test(sectionKey))for(const q of questions)for(const r of rankedReadings(q.text,corpus.readings))units.add(r.unit);
 for(const r of corpus.readings.filter(r=>units.has(r.unit)))result.push({source:"Grade 12 Unit "+r.unit+" — "+grade12SkillTopics[r.unit as keyof typeof grade12SkillTopics].reading,text:r.passage});
 return result;
}
