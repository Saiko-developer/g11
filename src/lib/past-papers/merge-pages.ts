import {pastPaperImportSchema,type PastPaperImport} from "./import-schema";
import {MISSING_SECTION_INSTRUCTIONS} from "./extraction";
export function mergePagePapers(papers:PastPaperImport[]){
 if(!papers.length)throw Error("No pages extracted.");
 const first=papers[0];const sections:PastPaperImport["sections"]=[];
 const warnings:string[]=[];
 for(const [index,paper] of papers.entries()){
  for(const section of paper.sections){
   // Never silently collapse repeated questions or passages at page boundaries.
   const previous=sections.find(s=>s.key===section.key);
   if(!previous){sections.push(structuredClone(section));continue;}
   const instructionConflict=previous.instructions!==section.instructions&&previous.instructions!==MISSING_SECTION_INSTRUCTIONS&&section.instructions!==MISSING_SECTION_INSTRUCTIONS;
   const expressionConflict=!!previous.expressions?.length&&!!section.expressions?.length&&JSON.stringify(previous.expressions)!==JSON.stringify(section.expressions);
   if(instructionConflict || expressionConflict || section.questions.some(q=>previous.questions.some(old=>old.number===q.number)) || section.passages.some(p=>previous.passages.some(old=>old.key===p.key))){
    let key=section.key+" [page "+(index+1)+"]";let suffix=2;while(sections.some(s=>s.key===key))key=section.key+" [page "+(index+1)+"-"+suffix+++"]";
    sections.push({...structuredClone(section),key});warnings.push("Page "+(index+1)+": repeated section or identifiers. Review and reconcile manually.");
   }else{if(previous.instructions===MISSING_SECTION_INSTRUCTIONS&&section.instructions!==MISSING_SECTION_INSTRUCTIONS){previous.instructions=section.instructions;warnings.push("Section "+section.key+": instructions recovered from another page with the same section identifier; verify against original.");}else if(section.instructions===MISSING_SECTION_INSTRUCTIONS){warnings.push("Page "+(index+1)+": section "+section.key+" continued without instructions; verify section association.");}if(!previous.expressions?.length&&section.expressions?.length)previous.expressions=section.expressions;previous.questions.push(...section.questions);previous.passages.push(...section.passages);if(previous.marks!==section.marks)previous.marks=null;}
  }
 }
 for(const s of sections)if(s.instructions===MISSING_SECTION_INSTRUCTIONS)warnings.push("Section "+s.key+": unresolved instructions. Enter the original instructions before publishing.");
 const unique=(v:(number|null)[])=>{const values=[...new Set(v.filter(x=>x!==null))];return values.length===1?values[0]:null;};
 return {paper:pastPaperImportSchema.parse({...first,totalMarks:unique(papers.map(p=>p.totalMarks)),durationMinutes:unique(papers.map(p=>p.durationMinutes)),sections}),warnings};
}
