import {sectionOneItem} from "../section-one-format";
import type {ExamSection,MockExamPaper} from "@/lib/mockExam";
import type {TopicItem} from "./topic-bank";
export function examPracticeItems(paper:MockExamPaper,part:string):TopicItem[]{
 const out:TopicItem[]=[];
 for(const s of paper.sections){
 const add=(id:string,text:string,answer:string,options?:string[],context?:string,instruction=s.instructions,open=false)=>{if(!text?.trim()||!answer?.trim())return;out.push({id:"generated:"+s.id+":"+id,topic:s.title,text,answer,options,context,instruction,source:"AI-generated exam practice"+(paper.generationSource?" · "+paper.generationSource.provider+" / "+paper.generationSource.model:""),hint:"",category:open?"writing":"exam"});};
 const fills=(items:{number:number;sentence:string;answer:string;hint?:string}[],context?:string,instruction?:string)=>items.forEach(q=>add(String(q.number),q.hint?q.sentence.replace(/_{3,}/,q.hint+"______"):q.sentence,q.answer,undefined,context,instruction));
 const qa=(items:{number:number;question:string;answer:string}[],context?:string,instruction?:string)=>items.forEach(q=>add(String(q.number),q.question,q.answer,undefined,context,instruction));
 switch(s.type){
 case "fill":fills(s.items);break;
 case "mcq":s.items.forEach(q=>add(String(q.number),q.sentence,q.options.find(o=>o.label===q.answer)?.text??"",q.options.map(o=>o.text)));break;
 case "transformation":s.items.forEach(q=>add(String(q.number),q.sentence,q.answer,undefined,undefined,"Rewrite using "+q.instruction+(q.underline?" · Emphasised words: "+q.underline:"")));break;
 case "poetry":if(part!=="IV-B")fills(s.partA,undefined,"Complete the original lines of verse.");if(part!=="IV-A")qa(s.partB,undefined,"Answer in complete sentences.");break;
 case "passage":fills(s.partA,s.passage,"Complete the sentences using the passage.");qa(s.partB,s.passage,"Answer in complete sentences.");break;
 case "passage_extended":s.definitions.forEach(q=>add(String(q.number),q.definition,q.answer,undefined,s.passage,"Find the matching word in the passage."));qa(s.partB,s.passage,"Answer in complete sentences.");break;
 case "functional":{const dialogue=s.dialogue.map(q=>q.speaker+": "+q.text).join("\n");s.dialogue.filter(q=>q.answer).forEach((q,i)=>add("a"+i,q.speaker+": "+q.text,q.answer!,s.wordBank,dialogue,"Complete the dialogue."));s.matches.forEach(q=>add("b"+q.number,q.question,q.answer,s.phraseBank,undefined,"Complete the exchange."));break;}
 case "writing":s.prompts.forEach((q,i)=>add(String(i),q,s.sampleAnswers?.[i]??"",undefined,undefined,"Choose a prompt. Suggested limit: "+s.maxWords+" words.",true));break;
 }
 }
 return part==="I"?out.flatMap(q=>{const item=sectionOneItem(q);return item?[item]:[];}):out;
}
