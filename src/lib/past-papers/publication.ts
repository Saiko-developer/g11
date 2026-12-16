import {practiceCategories,questionCategory} from "./student-ui";
import type {PastPaperImport} from "./import-schema";
import {sharedPassages} from "./context";
import {MISSING_SECTION_INSTRUCTIONS} from "./extraction";
export type PublicationIssue={kind:"source"|"answer"|"review"|"paper";message:string;sectionIndex?:number;questionIndex?:number;passageIndex?:number;expressionIndex?:number;field?:"instructions"|"text"|"passage"|"expression"|"answer"};
export function publicationIssues(paper:PastPaperImport):PublicationIssue[]{
 const issues:PublicationIssue[]=[];
 const unreadable=(s:string)=>/\[UNREADABLE\]/i.test(s);
 if(paper.paperType!=="matriculation"&&paper.paperType!=="official_sample")issues.push({kind:"paper",message:"Only verified official papers can be published in Past Paper Mastery."});
 if(/^test(?:[-_ ]|$)/i.test(paper.paperCode)||/synthetic|test fixture/i.test(paper.sourceReference))issues.push({kind:"paper",message:"Test content cannot be published."});
 if(/^https?:\/\/(?:www\.)?google\.com\/?$/i.test(paper.sourceReference.trim()))issues.push({kind:"paper",message:"Replace placeholder Google URL with the actual source reference."});
 const known=paper.sections.filter(s=>s.marks!==null);
 const sum=known.reduce((n,s)=>n+(s.marks??0),0);
 if(paper.totalMarks!==null&&(sum>paper.totalMarks+0.00001||(known.length===paper.sections.length&&Math.abs(sum-paper.totalMarks)>0.00001)))issues.push({kind:"paper",message:"Section marks conflict with the paper total. Reconcile with the original scan before publishing."});
 paper.sections.forEach((s,sectionIndex)=>{
 const add=(issue:Omit<PublicationIssue,"sectionIndex">)=>issues.push({...issue,sectionIndex});
 if(!practiceCategories.some(c=>c.id===questionCategory(s.key))||/^\s*(TV\s*\(B\)|VIEL)\.?\s*$/i.test(s.key))add({kind:"source",message:"Section identifier requires verification against the original paper."});
 const marked=s.questions.filter(q=>q.marks!==null);
 const itemSum=marked.reduce((n,q)=>n+(q.marks??0),0);
 if(s.marks!==null&&!/choose|either|any one|one of/i.test(s.instructions)&&marked.length===s.questions.length&&Math.abs(itemSum-s.marks)>0.00001)add({kind:"paper",message:"Question marks conflict with section marks. Check the original paper."});
 if(/unlabeled|\[page \d/i.test(s.key))add({kind:"source",message:"Unresolved continuation or duplicate section identifier; reconcile with original paper."});
 if(!s.instructions.trim()||s.instructions.includes(MISSING_SECTION_INSTRUCTIONS))add({kind:"source",field:"instructions",message:"Missing original section instructions"});
 else if(unreadable(s.instructions))add({kind:"source",field:"instructions",message:"Unreadable section instructions"});
 s.passages.forEach((p,passageIndex)=>{if(!p.text.trim()||unreadable(p.text))add({kind:"source",field:"passage",passageIndex,message:"Passage "+p.key+": missing or unreadable text"});});
 s.expressions?.forEach((x,expressionIndex)=>{if(!x.trim()||unreadable(x))add({kind:"source",field:"expression",expressionIndex,message:"Expression "+(expressionIndex+1)+": missing or unreadable text"});});
 s.questions.forEach((q,questionIndex)=>{
 if(!q.text.trim()||unreadable(q.text))add({kind:"source",field:"text",questionIndex,message:"Question "+q.number+": missing or unreadable text"});
 if(q.aiAnswerPending)add({kind:"review",field:"answer",questionIndex,message:"Question "+q.number+": answer review pending"});
 if(!q.acceptedAnswers.some(a=>a.trim())&&!q.markingCriteria?.trim())add({kind:"answer",field:"answer",questionIndex,message:"Question "+q.number+": missing answer or marking criteria"});
 });
 });
 return issues;
}
export function assertPublishable(paper:PastPaperImport){
 const issues=publicationIssues(paper);
 if(issues.length)throw new Error("Publication blocked ("+issues.length+" issues): "+issues.slice(0,8).map(i=>(i.sectionIndex===undefined?"":"Section "+paper.sections[i.sectionIndex].key+" — ")+i.message).join("; ")+(issues.length>8?"; see Publication Readiness for remaining issues.":""));
}
export function studentPaper(paper:PastPaperImport){
 return {year:paper.year,region:paper.region,paperCode:paper.paperCode,paperType:paper.paperType,totalMarks:paper.totalMarks,durationMinutes:paper.durationMinutes,sections:paper.sections.map(s=>({key:s.key,instructions:s.instructions,marks:s.marks,expressions:s.expressions,passages:s.passages.length?s.passages:sharedPassages(paper.sections,s).map(({key,text})=>({key,text})),questions:s.questions.map(q=>({number:q.number,text:q.text,marks:q.marks,passageKey:q.passageKey??null,topics:q.topics}))}))};
}
