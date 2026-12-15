import type {MockExamPaper} from "./mockExam";
export const SECTION_ONE_INSTRUCTION="Complete each sentence with an appropriate word. The initial letters are given.";
/** Only adapt a single blank and a known single word or hyphenated compound. */
export function sectionOneBlank(text:string,answer:string){
 const word=answer.trim();
 if(!/^[A-Za-z]+(?:[-'][A-Za-z]+)*$/.test(word))return null;
 const blanks=[...text.matchAll(/_{3,}/g)];
 if(blanks.length!==1)return null;
 const blank=blanks[0],index=blank.index!;
 const prefix=text.slice(0,index);
 const existing=/[A-Za-z]+$/.exec(prefix)?.[0];
 if(existing&&existing.length!==1)return null;
 const initial=word[0];
 return {sentence:prefix.slice(0,existing?-1:prefix.length)+"______"+text.slice(index+blank[0].length),hint:initial};
}
export function sectionOneItem<T extends {text:string;answer:string;instruction:string}>(item:T):T|null{
 const blank=sectionOneBlank(item.text,item.answer);
 return blank?{...item,text:blank.sentence.replace("______",blank.hint+"______"),instruction:SECTION_ONE_INSTRUCTION}:null;
}
/** Canonical paper representation stores the blank and hint separately. */
export function normalizeSectionOnePaper(paper:MockExamPaper,expected?:number):MockExamPaper{
 return {...paper,sections:paper.sections.map(section=>{
  if(section.id!=="I")return section;
  if(section.type!=="fill"||!Array.isArray(section.items)||(expected!==undefined&&section.items.length!==expected))throw Error("Invalid Section I question count or format.");
  return {...section,instructions:SECTION_ONE_INSTRUCTION,items:section.items.map(item=>{
   const blank=typeof item.sentence==="string"&&typeof item.answer==="string"?sectionOneBlank(item.sentence,item.answer):null;
   if(!blank)throw Error("Section I requires one blank and a valid word answer.");
   return {...item,...blank};
  })};
 })};
}
