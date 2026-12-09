import {pastPaperImportSchema,type PastPaperImport} from "./import-schema";
export function mergePagePapers(papers:PastPaperImport[]){
 if(!papers.length)throw Error("No pages extracted.");
 const first=papers[0];const sections:PastPaperImport["sections"]=[];
 const warnings:string[]=[];
 for(const [index,paper] of papers.entries()){
  for(const section of paper.sections){
   // Never silently collapse repeated questions or passages at page boundaries.
   const previous=sections.find(s=>s.key===section.key);
   if(!previous){sections.push(structuredClone(section));continue;}
   if(previous.instructions!==section.instructions || section.questions.some(q=>previous.questions.some(old=>old.number===q.number)) || section.passages.some(p=>previous.passages.some(old=>old.key===p.key))){
    const key=section.key+" [page "+(index+1)+"]";
    sections.push({...structuredClone(section),key});warnings.push("Page "+(index+1)+": repeated section or identifiers. Review and reconcile manually.");
   }else{previous.questions.push(...section.questions);previous.passages.push(...section.passages);if(previous.marks!==section.marks)previous.marks=null;}
  }
 }
 const unique=(v:(number|null)[])=>{const values=[...new Set(v.filter(x=>x!==null))];return values.length===1?values[0]:null;};
 return {paper:pastPaperImportSchema.parse({...first,totalMarks:unique(papers.map(p=>p.totalMarks)),durationMinutes:unique(papers.map(p=>p.durationMinutes)),sections}),warnings};
}
