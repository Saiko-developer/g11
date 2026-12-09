import type {UnitGrammar} from "@/data/grammar/types";
import {grammarTopic,UNKNOWN_GRAMMAR_TOPIC} from "@/lib/examGrammarTopics";
export type TopicItem={id:string;topic:string;text:string;answer:string;options?:string[];hint:string;source:string};
const g10=import.meta.glob("/src/data/grammar/unit*.ts",{eager:true});
const g11=import.meta.glob(["/src/lib/grade11Unit1Grammar.ts","/src/lib/grade11Unit2Grammar.ts","/src/lib/grade11GrammarLessons.ts"],{eager:true});
const g12=import.meta.glob("/src/data/grade12/unit*-grammar.ts",{eager:true});
import {additionalGrammar} from "@/data/grade12/additionalGrammar";
function units(modules:Record<string,unknown>){return Object.values(modules).flatMap(m=>Object.values(m as Record<string,unknown>)).filter((v):v is UnitGrammar=>!!v&&typeof v==="object"&&Array.isArray((v as UnitGrammar).sections));}
export function topicName(s:string){const t=grammarTopic(s);return t===UNKNOWN_GRAMMAR_TOPIC?s.trim():t;}
export function textbookTopicItems():TopicItem[]{
 const result:TopicItem[]=[];
 for(const [grade,collection] of [[10,units(g10)],[11,units(g11)],[12,[...units(g12),...Object.values(additionalGrammar)]]] as const){
 for(const u of collection)for(const s of u.sections){const q=s.quiz;if(!q?.questionEn?.trim()||!q.answerEn?.trim())continue;const t=grammarTopic(s.titleEn);const parent=grammarTopic(u.topicEn);result.push({id:grade+":"+u.unit+":"+s.id,topic:t!==UNKNOWN_GRAMMAR_TOPIC?t:parent!==UNKNOWN_GRAMMAR_TOPIC?parent:s.titleEn,text:q.questionEn,answer:q.answerEn,options:q.options,hint:q.hintMy,source:"Textbook study exercise · Grade "+grade+" Unit "+u.unit});}
 }
 return [...new Map(result.map(q=>[q.id,q])).values()];
}
