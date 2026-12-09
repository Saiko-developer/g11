import {pastPaperImportSchema,type PastPaperImport} from "./import-schema";
type Question=PastPaperImport["sections"][number]["questions"][number];
export const hasAnswer=(q:Question)=>q.acceptedAnswers.some(a=>a.trim())||!!q.markingCriteria?.trim();
export function mergeContinuation(paper:PastPaperImport,sourceIndex:number,targetIndex:number){
 const source=paper.sections[sourceIndex],target=paper.sections[targetIndex];
 if(!source||!target||sourceIndex===targetIndex)throw Error("Select two different sections.");
 if(source.questions.some(q=>target.questions.some(t=>t.number===q.number)))throw Error("Duplicate question numbers. Correct identifiers before merging.");
 if(source.passages.some(p=>target.passages.some(t=>t.key===p.key)))throw Error("Duplicate passage identifiers. Reconcile them before merging.");
 if(source.expressions?.length||target.expressions?.length)throw Error("Expression sections require manual reconciliation.");
 const merged={...target,marks:target.marks,passages:[...target.passages,...source.passages],questions:[...target.questions,...source.questions].map(q=>({...q,aiAnswerPending:hasAnswer(q)||q.aiAnswerPending}))};
 // Keep printed sequence, original target instructions and all answer data. Never sum section marks automatically.
 return pastPaperImportSchema.parse({...paper,sections:paper.sections.flatMap((s,i)=>i===sourceIndex?[]:[i===targetIndex?merged:s])});
}
export function approveReviewedSection(paper:PastPaperImport,sectionIndex:number,numbers:string[]){
 const section=paper.sections[sectionIndex];if(!section)throw Error("Section unavailable.");
 const chosen=new Set(numbers);
 return pastPaperImportSchema.parse({...paper,sections:paper.sections.map((s,i)=>i!==sectionIndex?s:{...s,questions:s.questions.map(q=>chosen.has(q.number)&&hasAnswer(q)?{...q,aiAnswerPending:false}:q)})});
}

// Explicit admin confirmation is required by the UI; never generate or change answer content here.
export function approveAllReviewedAnswers(paper:PastPaperImport){
 return pastPaperImportSchema.parse({...paper,sections:paper.sections.map(s=>({...s,questions:s.questions.map(q=>q.aiAnswerPending&&hasAnswer(q)?{...q,aiAnswerPending:false}:q)}))});
}
