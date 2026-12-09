import type {PastPaperImport} from "./import-schema";
type Question=PastPaperImport["sections"][number]["questions"][number];
export function normalizePracticeAnswer(s:string){return s.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase();}
export function gradePracticeAnswer(q:Question,answer:string,instructions:string,sectionKey=""){
 const accepted=q.acceptedAnswers;
 const match=accepted.some(a=>normalizePracticeAnswer(a)===normalizePracticeAnswer(answer));
 // Unmatched free text is not proof of an incorrect answer. Writing and open-ended responses need human review.
 const openEnded=/essay|letter|composition|paragraph writing|write (?:a|an|your|about)|in your own words|summari[sz]e|report writing/i.test(instructions+" "+q.text)||/^\s*(?:VIII|IX)(?:\b|[.(])/i.test(sectionKey);
 const status: "correct"|"not_matched"|"self_review"=openEnded||!accepted.length?"self_review":match?"correct":"not_matched";
 return {status,acceptedAnswers:accepted,explanation:q.explanation??null,markingCriteria:q.markingCriteria??null};
}
