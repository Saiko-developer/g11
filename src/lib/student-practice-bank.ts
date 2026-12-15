import type {PracticeSkill} from "@/lib/practice";
import {textbookTopicItems,type TopicItem} from "@/lib/past-papers/topic-bank";
const ten=import.meta.glob<{default:unknown}>("/src/data/textbookUnit*.json",{eager:true});
const eleven=import.meta.glob<{default:unknown}>("/src/data/grade11/textbook/unit*.json",{eager:true});
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>v&&typeof v==="object"&&!Array.isArray(v)?v as Obj:{};
const arr=(v:unknown)=>Array.isArray(v)?v:[];
const str=(v:unknown)=>typeof v==="string"?v:"";
const strings=(v:unknown)=>arr(v).filter((x):x is string=>typeof x==="string"&&!!x.trim());
export type StudentPracticeItem=TopicItem & {reviewOnly?:boolean};
const existing=textbookTopicItems();
export function studentPracticeItems(grade:10|11|12,unit:number,skill:PracticeSkill):StudentPracticeItem[]{
 const out:StudentPracticeItem[]=[];
 const add=(id:string,text:string,instruction:string,answer:string,context="",options:string[]=[],reviewOnly=false,alternatives:string[]=[])=>{
  if(!text.trim()||!instruction.trim()||(!answer.trim()&&!reviewOnly))return;
  out.push({id:"practice:"+grade+":"+unit+":"+skill+":"+id,text,instruction,answer,context:context||undefined,options:options.length?options:undefined,alternatives,reviewOnly,hint:"",category:skill,topic:skill,source:"Grade "+grade+" · Unit "+unit+" · Textbook"});
 };
 const dependent=(s:string)=>/\b(?:picture|diagram|chart|column|table|example above|listen to|exercise [a-z])\b/i.test(s);
 if(grade===10){
  const data=obj(ten["/src/data/textbookUnit"+unit+".json"]?.default);
  for(const sec of arr(data.sections).map(obj)){
   const name=str(sec.lesson).toLowerCase();
   if(name.includes(skill)){
    const passage=arr(obj(sec.reading_passage).paragraphs).map(p=>str(obj(p).english_text)).filter(Boolean).join("\n\n");
    const groups={...sec,...obj(sec.comprehension)};
    for(const [part,v] of Object.entries(groups)){if(!part.startsWith("part_"))continue;const g=obj(v),instruction=str(g.instructions);if(dependent(instruction))continue;
     for(const [i,v] of arr(g.exercises).entries()){const q=obj(v);const answer=str(q.correct_answer)||str(q.answer)||str(q.function)||strings(q.apposition_phrases).join("; ");add(part+":"+i,str(q.text)||str(q.question)||str(q.utterance),instruction,answer,passage,strings(q.choices),false,[str(q.alternative_answer)].filter(Boolean));}
    }
   }
   if(str(sec.type).toLowerCase().includes(skill)&&skill==="writing")for(const [i,v] of arr(sec.questions).entries()){const q=obj(v);add("writing:"+i,str(q.question),str(sec.intro)||"Write your answer.",str(q.suggested_answer),"",[],true);}
  }
 }else if(grade===11){
  const base="/src/data/grade11/textbook/unit"+unit;
  const raw=eleven[base+".json"]?.default, keysDoc=obj(eleven[base+"-keys.json"]?.default),answerDoc=obj(eleven[base+"-answer.json"]?.default);
  const keys:Record<string,Obj>={...Object.fromEntries(Object.entries(keysDoc).map(([k,v])=>[k,obj(v)])),...Object.fromEntries(Object.entries(obj(answerDoc.items)).map(([k,v])=>[k,obj(v)]))};
  for(const sec of arr(answerDoc.sections).map(obj))for(const k of arr(sec.items).map(obj))if(str(k.blockId))keys[str(k.blockId)]=k;
  if(Array.isArray(raw)){
   for(const sec of raw.map(obj)){
    if(str(sec.title).toLowerCase()!==skill)continue;
    const blocks=arr(sec.blocks).map(obj),passage=skill==="reading"?blocks.filter(b=>b.area==="lesson"&&b.t==="para").map(b=>str(b.x)).join("\n\n"):"";
    let instruction="";
    for(const b of blocks){if(b.t==="ins"){instruction=str(b.x);continue;}if(b.t!=="q"||b.area!=="exercise"||dependent(instruction))continue;
     const key=keys[str(b.id)]??{};const review=skill==="writing"||key.kind==="open"||b.response==="personal"||key.status==="personal-response";
     add(str(b.id),str(b.x),instruction,str(key.answer)||str(b.a),passage,strings(b.choices),review);}
   }
  }else{
   const section=obj(obj(obj(raw).skills)[skill]);
   for(const g of arr(section.groups).map(obj)){if(g.table||g.audio||dependent(str(g.instruction))||skill==="reading")continue;
    for(const q of arr(g.items).map(obj)){const k=keys[str(q.id)]??{};const review=skill==="writing"||k.kind==="open";let answer=str(k.answer);const choices=strings(q.choices);if(choices.length&&/^[a-d]$/i.test(answer))answer=choices[answer.toLowerCase().charCodeAt(0)-97]??answer;add(str(q.id),str(q.prompt),str(g.instruction),answer,"",choices,review);}
   }
  }
 }else{
  for(const q of existing.filter(q=>q.id.startsWith("source-v2:12:"+unit+":"+skill+":")&&q.category===skill))out.push(q);
 }
 return out;
}
