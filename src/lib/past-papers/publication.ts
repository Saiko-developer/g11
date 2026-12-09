import type {PastPaperImport} from "./import-schema";
import {MISSING_SECTION_INSTRUCTIONS} from "./extraction";
export function assertPublishable(paper:PastPaperImport){
 if(paper.paperType!=="matriculation" && paper.paperType!=="official_sample") throw new Error("Only verified official papers can be published in Past Paper Mastery.");
 if(/^test(?:[-_ ]|$)/i.test(paper.paperCode) || /synthetic|test fixture/i.test(paper.sourceReference)) throw new Error("Test content cannot be published.");
 if(paper.sections.some(s=>s.instructions.includes(MISSING_SECTION_INSTRUCTIONS)||/\[UNREADABLE\]/i.test(s.instructions)||s.passages.some(p=>/\[UNREADABLE\]/i.test(p.text))||s.expressions?.some(x=>/\[UNREADABLE\]/i.test(x))||s.questions.some(q=>/\[UNREADABLE\]/i.test(q.text))))throw new Error("Resolve missing instructions and unreadable source text before publication.");
 if(paper.sections.some(s=>s.questions.some(q=>q.aiAnswerPending)))throw new Error("Review and approve every AI answer before publication.");
 if(paper.sections.some(s=>s.questions.some(q=>!q.acceptedAnswers.length&&!q.markingCriteria))) throw new Error("Every question needs a reviewed answer or marking criteria.");
}
export function studentPaper(paper:PastPaperImport){
 return {year:paper.year,region:paper.region,paperCode:paper.paperCode,paperType:paper.paperType,totalMarks:paper.totalMarks,durationMinutes:paper.durationMinutes,sections:paper.sections.map(s=>({key:s.key,instructions:s.instructions,marks:s.marks,expressions:s.expressions,passages:s.passages,questions:s.questions.map(q=>({number:q.number,text:q.text,marks:q.marks,passageKey:q.passageKey??null,topics:q.topics}))}))};
}
