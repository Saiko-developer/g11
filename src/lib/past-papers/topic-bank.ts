import {grammarTopic,UNKNOWN_GRAMMAR_TOPIC} from "@/lib/examGrammarTopics";
import {textbookUnits} from "@/data/grade12/textbookUnits";
import {grade12SkillTopics} from "@/data/grade12/syllabus";
import core from "@/data/grade12/unit1-core.json";
import {unit1Keys} from "@/data/grade12/unit1-support";
export type TopicItem={id:string;topic:string;text:string;answer:string;alternatives?:string[];options?:string[];hint:string;source:string;instruction:string;context?:string;category:string};
const g10=import.meta.glob<{default:unknown}>("/src/data/textbookUnit*.json",{eager:true});
const g11=import.meta.glob<{default:unknown}>("/src/data/grade11/textbook/unit*.json",{eager:true});
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>v&&typeof v==="object"&&!Array.isArray(v)?v as Obj:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const str=(v:unknown)=>typeof v==="string"?v:"";
const strings=(v:unknown)=>arr(v).filter((x):x is string=>typeof x==="string"&&!!x.trim());
export function topicName(s:string){const t=grammarTopic(s);return t===UNKNOWN_GRAMMAR_TOPIC?s.trim():t;}
function topic(category:string,title:string,instruction:string,text:string){if(category!=="grammar")return title||category;const cue=text.match(/\(([^()]+)\)\s*\.?$/)?.[1]??"";for(const s of [cue,instruction,title]){if(/\bwithout\s*\+?\s*v[- ]?ing/i.test(s))return "Without + V-ing";if(/\bafter\s*\+?\s*v[- ]?ing/i.test(s))return "After + V-ing";if(/\binversion\b/i.test(s))return "Inversion";const t=grammarTopic(s);if(t!==UNKNOWN_GRAMMAR_TOPIC)return t;}return "Sentence transformation";}
export function textbookTopicItems():TopicItem[]{
 const out:TopicItem[]=[];
 function add(id:string,grade:number,unit:number,category:string,title:string,instruction:string,text:string,answer:string,options:string[]=[],context="",alternatives:string[]=[],hint=""){
 if(grade<12&&category!=="grammar")return;
 if(category==="reading"&&!/\b(?:give|write|answer)\b.*\b(?:answer|question|sentence)\b/i.test(instruction))return;
 if(category==="grammar"&&!/\b(rewrite|join|combine|change|transform|rephrase|replace|begin|start|omit)\b/i.test(instruction))return;
 if(!text.trim()||!answer.trim()||!instruction.trim()||!/[A-Za-z]/.test(text))return;
 if(/\b(?:look at|refer to) (?:the |a )?(?:map|picture|diagram|table|chart)|\blisten to\b|\bcolumn [ab]\b/i.test(instruction)&&!context)return;
 out.push({id:"source-v2:"+id,category,topic:topic(category,title,instruction,text),text,answer,options:options.length?options:undefined,alternatives,hint,source:"Grade "+grade+" · Unit "+unit+" · Textbook exercise",instruction,context:context||undefined});
 }
 for(const [path,m] of Object.entries(g10)){
 const unit=Number(/textbookUnit(\d+)\.json$/.exec(path)?.[1]);if(!unit)continue;const data=obj(m.default);
 for(const sec of arr(data.sections).map(obj)){
 const category=/reading/i.test(str(sec.lesson))?"reading":/vocabulary/i.test(str(sec.lesson))?"vocabulary":/grammar/i.test(str(sec.lesson))?"grammar":"";
 if(category!=="grammar")continue;
 const passage=arr(obj(sec.reading_passage).paragraphs).map(p=>str(obj(p).english_text)).filter(Boolean).join("\n\n");
 for(const [part,value] of Object.entries(category==="reading"?obj(sec.comprehension):sec)){
 if(!part.startsWith("part_"))continue;const p=obj(value),instruction=str(p.instructions);
 if(/\b(?:table|column|exercise [a-z])\b/i.test(instruction))continue;
 for(const [i,v] of arr(p.exercises).entries()){const q=obj(v);const answer=str(q.correct_answer)||str(q.answer)||str(q.function)||strings(q.apposition_phrases).join("; ");
 add("10:"+unit+":"+category+":"+part+":"+i,10,unit,category,str(sec.topic),instruction,str(q.text)||str(q.question)||str(q.utterance),answer,strings(q.choices),passage,[str(q.alternative_answer)].filter(Boolean));}
 }
 }
 }
 for(let unit=1;unit<=12;unit++){
 const base="/src/data/grade11/textbook/unit"+unit;
 const data=g11[base+".json"]?.default;
 const rawKeys=obj(g11[base+"-keys.json"]?.default),answerDoc=obj(g11[base+"-answer.json"]?.default);
 const keys:Record<string,Obj>={...Object.fromEntries(Object.entries(rawKeys).map(([k,v])=>[k,obj(v)])),...Object.fromEntries(Object.entries(obj(answerDoc.items)).map(([k,v])=>[k,obj(v)]))};
 for(const sec of arr(answerDoc.sections).map(obj))for(const k of arr(sec.items).map(obj))if(str(k.blockId))keys[str(k.blockId)]=k;
 if(Array.isArray(data)){
 for(const sec of data.map(obj)){
 const category=str(sec.title).toLowerCase();if(category!=="grammar")continue;
 let instruction="";for(const b of arr(sec.blocks).map(obj)){
 if(b.t==="ins"){instruction=str(b.x);continue;}
 if(b.t!=="q"||b.area!=="exercise")continue;
 const k=keys[str(b.id)]??{};if(!str(k.answer)||k.kind==="open"||k.status==="personal-response"||/table|column|exercise [a-z]|example above|picture/i.test(instruction))continue;
 add("11:"+unit+":"+str(b.id),11,unit,category,instruction,instruction,str(b.x),str(k.answer),[],"",[],str(k.answerMy));
 }
 }
 }else{
 for(const [category,value] of Object.entries(obj(obj(data).skills))){
 if(category!=="grammar")continue;
 for(const g of arr(obj(value).groups).map(obj)){
 if(g.table||g.audio||/table|column|exercise [a-z]|picture/i.test(str(g.instruction)))continue;
 for(const q of arr(g.items).map(obj)){const k=keys[str(q.id)]??{};if(!str(k.answer)||k.kind==="open")continue;add("11:"+unit+":"+str(q.id),11,unit,category,str(g.instruction),str(g.instruction),str(q.prompt),str(k.answer),strings(q.choices),"",[],str(k.answerMy));}
 }
 }
 }
 }
 for(const category of ["reading","vocabulary","grammar"] as const){
 for(const [i,g] of core[category].entries()){const part=/^([A-Z])\./.exec(g.instruction)?.[1];if(!part)continue;const answers=unit1Keys[category+":"+part]??[];if(/column|table|exercise [a-z]/i.test(g.instruction))continue;
 for(const [j,q] of g.questions.entries())add("12:1:"+category+":"+i+":"+j,12,1,category,grade12SkillTopics[1][category],g.instruction,q,answers[j]??"",[],category==="reading"?core.paragraphs.join("\n\n"):"");
 }
 }
 for(const [n,u] of Object.entries(textbookUnits)){
 const unit=Number(n);
 for(const category of ["reading","vocabulary","grammar"] as const)for(const [i,g] of u.exercises[category].entries()){
 const instruction=g.instruction;const context=g.reference??(category==="reading"?u.reading.join("\n\n"):"");
 if(/\b(?:table|column|exercise [a-z])\b/i.test(instruction)&&!g.reference)continue;
 for(const [j,q] of g.items.entries())add("12:"+unit+":"+category+":"+i+":"+j,12,unit,category,grade12SkillTopics[unit][category],instruction,q.text,q.answer??"",[...(q.choices??[])],context);
 }
 }
 return [...new Map(out.map(q=>[q.id,q])).values()];
}
