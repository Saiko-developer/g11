import {parseMultipleChoice,questionCategory} from "./student-ui";
import type {PastPaperImport} from "./import-schema";
type Question=Pick<PastPaperImport["sections"][number]["questions"][number],"text"|"acceptedAnswers"|"explanation"|"markingCriteria">;
export function normalizePracticeAnswer(s:string){return s.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase();}
export function gradePracticeAnswer(q:Question,answer:string,instructions:string,sectionKey=""){
 const accepted=q.acceptedAnswers;
 const mcq=questionCategory(sectionKey)==="II"?parseMultipleChoice(q.text):null;
 const normalize=(value:string)=>{const v=normalizePracticeAnswer(value);if(!mcq)return v;const label=/^\(?([abc])\)?[. :]*$/i.exec(v);if(label)return normalizePracticeAnswer(mcq.options.find(o=>o.label.toLowerCase()===label[1].toLowerCase())?.value??v);const prefixed=/^\(?([abc])\)?[. :]+(.+)$/i.exec(v);if(prefixed){const option=mcq.options.find(o=>o.label.toLowerCase()===prefixed[1].toLowerCase());if(option&&normalizePracticeAnswer(option.value)===normalizePracticeAnswer(prefixed[2]))return normalizePracticeAnswer(option.value);}return v;};
 const match=accepted.some(a=>normalize(a)===normalize(answer));
 // Unmatched free text is not proof of an incorrect answer. Writing and open-ended responses need human review.
 const openEnded=/essay|letter|composition|paragraph writing|write (?:a|an|your|about)|in your own words|summari[sz]e|report writing/i.test(instructions+" "+q.text)||/^\s*(?:VIII|IX)(?:\b|[.(])/i.test(sectionKey);
 const status: "correct"|"not_matched"|"self_review"=openEnded||!accepted.length?"self_review":match?"correct":"not_matched";
 return {status,acceptedAnswers:accepted,explanation:q.explanation??null,markingCriteria:q.markingCriteria??null};
}
