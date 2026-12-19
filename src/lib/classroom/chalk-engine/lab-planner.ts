/**
 * Teaching Lab V2 pilot: plan scenes from the exact published narration and
 * the matching teacher-reviewed support. No new script, speech or database writes.
 * The existing Chalk geometry and audio clock render these plans.
 */
import core from "@/data/grade12/unit1-core.json";
import archivedReading from "@/data/classroom/grade12-unit1-reading-split-scripts.json";
import { grade12Unit1Lessons } from "@/data/classroom/grade12-unit1";
import type { Grade12BoardSupport } from "../grade12-board";
import { spokenStepAt, type ReadingLesson } from "../types";
import { cueFraction } from "../chalk-timeline";
import type { BoardColor, BoardElement } from "./schema";
import type { DrawingPage } from "./lesson";
import { shapeOf } from "./shapes";

export function isTeachingLabPilot(lesson: ReadingLesson) {
  return lesson.grade === 12 && lesson.unit === 1 &&
    /^g12-u1-(reading|grammar|writing)-board$/.test(lesson.id) &&
    (["reading", "grammar", "writing"].includes(lesson.section ?? "reading"));
}

const colors = ["blue", "green", "purple", "orange"] as const;
function words(text: string) {
  return text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}
function escapeRegex(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
/** Match punctuation variants but return the actual recording's exact substring. */
function locate(source: string, value: string, from = 0): { text: string; at: number } | null {
  if (/[\u1000-\u109f]/u.test(value)) { const at=source.indexOf(value,from); return at<0?null:{text:value,at}; }
  const tokens = words(value);
  if (!tokens.length) return null;
  const pattern = tokens.map(escapeRegex).join("[^\\p{L}\\p{M}\\p{N}]+");
  const re = new RegExp("(?<![\\p{L}\\p{M}\\p{N}])" + pattern + "(?![\\p{L}\\p{M}\\p{N}])", "giu");
  re.lastIndex = from;
  const found = re.exec(source);
  return found ? {text: found[0], at: found.index} : null;
}
function exactCue(source: string, match: {text:string;at:number}) {
  if (cueFraction(source, match.text) !== null) return match.text;
  // Extend to following words rather than anchoring at an earlier occurrence.
  for (const next of source.slice(match.at + match.text.length, match.at + 180).matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    const phrase=source.slice(match.at,match.at+match.text.length+next.index!+next[0].length);
    if(phrase.length<=180 && cueFraction(source,phrase)!==null)return phrase;
  }
  return null;
}
function anchor(source: string, value: string) {
  const match = locate(source, value);
  if (!match) return null;
  return exactCue(source, match);
}
function wrap(text: string, limit: number) {
  const tokens = /[\u1000-\u109f]/u.test(text) && typeof Intl.Segmenter!=="undefined"
    ? Array.from(new Intl.Segmenter("my",{granularity:"word"}).segment(text),x=>x.segment)
    : text.match(/\S+\s*|\s+/gu) ?? [];
  const lines:string[]=[]; let line="";
  for (const token of tokens) {
    if(line && (line+token).length>limit){lines.push(line.trim());line="";}
    line+=token;
  }
  if(line.trim())lines.push(line.trim());
  return lines.join("\n");
}
function text(id:string,x:number,y:number,value:string,color:BoardColor,cue="",size:"sm"|"md"|"lg"="md",align:"start"|"middle"="start"):BoardElement {
  return {id,type:"text",cue,x,y,text:value,color,size,align};
}
function arrow(id:string,x1:number,y1:number,x2:number,y2:number,color:BoardColor,cue:string):BoardElement{
  return {id,type:"arrow",cue,x1,y1,x2,y2,color};
}
function page(title:string, anchor:string, narration:string, elements:BoardElement[]):DrawingPage {
  return {title,anchor,start:anchor?cueFraction(narration,anchor)??0:0,elements};
}
function safePages(pages:DrawingPage[], narration:string) {
  const candidates=pages.filter(p=>p.elements.length>0 && p.elements.every(e=>{
    if(e.cue && cueFraction(narration,e.cue)===null)return false;
    const {x,y,w,h}=shapeOf(e,id=>p.elements.find(v=>v.id===id)).bbox;
    return x>=0&&y>=0&&x+w<=1000&&y+h<=600;
  })).sort((a,b)=>a.start-b.start);
  const accepted:DrawingPage[]=[];
  let last=-1;
  for(const p of candidates){
    if(p.start<=last)continue;
    accepted.push(p);
    last=Math.max(p.start,...p.elements.map(e=>e.cue?cueFraction(narration,e.cue)??p.start:p.start));
  }
  return accepted;
}

/** One persistent English sentence, with marks revealed at the explanation,
 * rather than a translation table. The approved recording remains the source. */
function reading(narration:string, support:Grade12BoardSupport) {
  const sources=grade12Unit1Lessons.reading.segments.filter(s=>/^p[0-9]+s[0-9]+$/.test(s.id));
  const thus=sources.find(s=>s.english.startsWith("Thus, manners"));
  const example=sources.find(s=>s.english.startsWith("For example, in our Myanmar"));
  const explicit=sources.filter(s=>locate(narration,s.english));
  const archiveIndex=archivedReading.findIndex(clip=>clip.text.trim()===narration.trim());
  const previousTranslation=archiveIndex>0&&/Explanation and grammar/i.test(archivedReading[archiveIndex].title)?archivedReading[archiveIndex-1].text:"";
  const context=sources.find(s=>s.english===support.currentSentence?.english);
  const paired=sources.filter(s=>previousTranslation&&locate(previousTranslation,s.english));
  const inferred=thus&&/Thus/i.test(narration)&&/polite or impolite/i.test(narration)&&/modal verb/i.test(narration)?thus:
    example&&/For example/i.test(narration)&&/a junior/i.test(narration)&&/before a senior does/i.test(narration)?example:context;
  const selected=explicit.length?explicit:inferred?[inferred]:paired;
  const pages:DrawingPage[]=[];
  // The introduction and its reasoning compare two related sentences; keep
  // them together instead of switching boards in the middle of the comparison.
  if(selected.length===2 && selected.map(s=>s.english).join(" ").length<=210){
    const elements:BoardElement[]=[];
    selected.forEach((source,i)=>{
      const match=locate(narration,source.english);
      const cue=match?exactCue(narration,match)??"":"";
      const y=85+i*145;
      elements.push(text("sentence-"+i,55,y,wrap(source.english,56),"ink",cue,"md"));
      const term=source.english.split(/\s+/)[0];
      const later=locate(narration,term,match?match.at+match.text.length:0);
      const marked=later?exactCue(narration,later):null;
      if(marked)elements.push({id:"term-"+i,type:"line",color:colors[i],cue:marked,x1:55,y1:y+10,x2:55+term.length*28*.46,y2:y+10});
    });
    elements.sort((a,b)=>(a.cue?cueFraction(narration,a.cue)??0:0)-(b.cue?cueFraction(narration,b.cue)??0:0));
    return {pages:[page("Reading · compare sentences","",narration,elements)],paragraph:selected[0].paragraph};
  }
  for(const source of selected){
    const spoken=locate(narration,source.english);
    const sentenceCue=spoken?exactCue(narration,spoken):null;
    const start=selected.length>1 ? sentenceCue??"" : "";
    const elements:BoardElement[]=[];
    const lines=source===example?[
      "For example, in our Myanmar culture and society,",
      "at mealtimes, it is bad manners for a junior",
      "to start eating before a senior does.",
    ]:wrap(source.english,56).split("\n");
    lines.forEach((line,i)=>elements.push(text("sentence-"+i,55,85+i*54,line,"ink","","md")));
    const after=spoken?spoken.at+spoken.text.length:0;
    const explanation=(term:string)=>{const hit=locate(narration,term,after);return hit?exactCue(narration,hit):null;};
    const add=(term:string,label:string,x:number,y:number,c:BoardColor,target?:string)=>{
      const cue=explanation(term);if(!cue)return;
      const index=lines.findIndex(l=>locate(l,target??term));
      if(index>=0&&term!=="ထမင်းစားချိန်"&&term!=="verb ing"&&term!=="starts eating"){
        const line=lines[index], offset=locate(line,target??term)!.at;
        const left=55+offset*28*.46,right=left+(target??term).length*28*.46;
        if(term==="modal verb"||term==="to infinitive"){
          elements.push({id:"mark-"+elements.length,type:"brace",cue,color:c,x1:right,y1:100+index*54,x2:left,y2:100+index*54});
        }else elements.push({id:"mark-"+elements.length,type:"line",cue,color:c,x1:left,y1:94+index*54,x2:right,y2:94+index*54});
      }
      if(term==="starts eating"){
        elements.push(text("reference-from",55,500,"does",c,cue,"md"),
          arrow("reference-arrow",140,490,260,490,c,cue),
          text("reference-to",280,500,"starts eating",c,cue,"md"));
      }else elements.push(text("note-"+elements.length,x,y,label,c,cue,"md"));
    };
    if(source===thus){
      add("Thus","Previous idea → result",55,220,"blue");
      add("good or bad","good ↔ bad",55,300,"green");
      add("polite or impolite","polite ↔ impolite",500,300,"purple");
      add("im ထည့်","im- = not",500,380,"purple","impolite");
      add("modal verb","can + be  →  modal + base verb",55,490,"orange","can be");
    }else if(source===example){
      add("For example","Previous idea → example",55,245,"blue");
      add("ထမင်းစားချိန်","Context: culture / mealtime",55,305,"green","at mealtimes");
      add("အစားထိုး Subject","It = dummy subject",55,365,"purple","it");
      add("to infinitive","for + a junior + to start",55,425,"orange","for a junior");
      add("verb ing","start + V-ing",550,425,"orange","start eating");
      add("starts eating","does → starts eating",55,500,"purple","does");
    }else{
      const terms=[...(support.parts??[]).map(p=>({term:p.text,label:p.label??p.text})),...support.focus.map(t=>({term:t,label:t}))];
      const seen=new Set<string>();
      for(const {term,label} of terms){
        if(seen.size>=4||seen.has(term)||term.length>55||label.length>60||!source.english.toLowerCase().includes(term.toLowerCase())||!explanation(term))continue;
        seen.add(term);add(term,label,55,270+(seen.size-1)*67,colors[(seen.size-1)%4]);
      }
    }
    // Translation clips retain the original sentence but reveal one underline
    // when the actual Burmese explanation begins, not a second translation.
    if(elements.every(e=>!e.cue)){
      const translation=narration.slice(after).match(/[\u1000-\u109f][^။\n]{8,60}/u);
      if(translation){const cue=exactCue(narration,{text:translation[0],at:after+translation.index!});if(cue)elements.push({id:"meaning-mark",type:"highlight",target:"sentence-0",style:"underline",color:"green",cue});}
    }
    elements.sort((a,b)=>(a.cue?cueFraction(narration,a.cue)??0:0)-(b.cue?cueFraction(narration,b.cue)??0:0));
    pages.push(page("Reading · sentence",start,narration,elements));
  }
  return {pages,paragraph:selected[0]?.paragraph};
}
function grammar(narration:string,support:Grade12BoardSupport):DrawingPage[]{
  const pages:DrawingPage[]=[];
  // Formula and examples are the reviewed board, not inferred from arbitrary words.
  const example = support.example || support.currentSentence?.english;
  const exampleCue=example ? anchor(narration,example) : null;
  if(example&&exampleCue && example.length<=170){
    const elements:BoardElement[]=[text("example",55,125,wrap(example,48),"blue",exampleCue,"lg")];
    const parts = support.parts?.filter(p=>p.label&&p.text.trim()).slice(0,3)??[];
    parts.forEach((p,i)=>{
      const cue=anchor(narration,p.label!) ?? anchor(narration,p.text);
      if(!cue)return;
      const x=165+i*335,c=colors[i];
      elements.push(text("part-"+i,x,315,wrap(p.text,20),c,cue,"md","middle"),
        arrow("role-link-"+i,x,355,x,400,c,cue),
        text("role-"+i,x,450,wrap(p.label!,22),c,cue,"sm","middle"));
    });
    pages.push(page("Sentence structure",exampleCue,narration,elements));
  }
  for(const formula of support.formulas){
    // Individual formula steps and operators retain the reviewed spelling.
    const parts=formula.split(/\s*(→|↔|\+)\s*/u);
    const values=parts.filter((_,i)=>i%2===0);
    if(values.length<2||values.length>4||values.some(v=>v.length>46))continue;
    const cues=values.map(v=>anchor(narration,v));
    const first=cues.find(Boolean);
    // Only introduce a reviewed formula if a concrete part was spoken.
    if(!first||cues.filter(Boolean).length<2)continue;
    const start= Math.min(...cues.filter((c):c is string=>!!c).map(c=>cueFraction(narration,c)!));
    const begin=cues.find(c=>c&&cueFraction(narration,c)===start)!;
    const elements:BoardElement[]=[];
    const slot=900/values.length;
    for(const [i,value] of values.entries()){
      const c=colors[i], x=50+slot*i+slot/2;
      // Missing exact cues never fabricate a timestamp or reveal future terms.
      const cue=cues[i];
      if(!cue)continue;
      elements.push(text("term-"+i,x,255,wrap(value,Math.floor(slot/17)),c,cue,"md","middle"));
      if(i>0&&cues[i-1]){
        const op=parts[2*i-1];
        if(op==="→")elements.push(arrow("operator-"+i,x-slot/2-35,305,x-slot/2+35,305,"orange",cue));
        else elements.push(text("operator-"+i,x-slot/2,330,op,"orange",cue,"lg","middle"));
      }
    }
    pages.push(page("Grammar pattern",begin,narration,elements));
  }
  return pages;
}
function modalPages(narration:string):DrawingPage[]{
  const variants=[{term:"can",meaning:"Ability / permission / possibility"},{term:"should",meaning:"Advice / recommendation"},{term:"must",meaning:"Obligation / strong necessity"}];
  return variants.flatMap(({term,meaning})=>{
    const cue=anchor(narration,term);
    if(!cue)return [];
    const elements:BoardElement[]=[
      text("modal",500,90,term.toUpperCase(),"blue",cue,"lg","middle"),
      text("meaning",500,155,meaning,"green",cue,"md","middle"),
      ...["Subject",term,"Base verb"].flatMap((label,i):BoardElement[]=>{
        const x=170+i*330,c=colors[i];
        return [{type:"rect",id:"rule-"+i,cue,x:x-140,y:245,w:280,h:115,color:c},
          text("term-"+i,x,315,label,c,cue,"md","middle"),
          ...(i?[text("plus-"+i,x-165,315,"+","orange",cue,"lg","middle")]:[])];
      }),
      arrow("reason",500,375,500,420,"orange",cue),
      text("why",500,470,"Why is this modal used in this sentence?","ink",cue,"md","middle")
    ];
    return [page("Modal · form and meaning",cue,narration,elements)];
  });
}
const writingTopics: {label:string;terms:string[]}[]=[
  {label:"Opening / greeting",terms:["greeting","opening","introduction","နှုတ်ဆက်","အစပိုင်း","စာအစ","အဖွင့်","ရင်းနှီး"]},
  {label:"Dress / appearance",terms:["formal clothes","dress","clothes","အဝတ်အစား","ဝတ်စုံ","ဝတ်စား","သပ်ရပ်"]},
  {label:"Interview behaviour",terms:["behaviour","behavior","knock","အပြုအမူ","တံခါးခေါက်","ယဉ်ကျေး","ပြုမူ"]},
  {label:"Prepare beforehand",terms:["preparation","prepare","responsibilities","ကြိုတင်ပြင်ဆင်","ကြိုတင်လေ့လာ","ကြိုတင်","ကြိုပြီး","လေ့လာ"]},
  {label:"Closing / encouragement",terms:["closing","conclusion","အဆုံးသတ်","အားပေး","အပိတ်"]},
];
function writing(narration:string):DrawingPage[]{
  const found=writingTopics.flatMap(topic=>{
    const cues=topic.terms.map(t=>anchor(narration,t)).filter((c):c is string=>!!c);
    const cue=cues.sort((a,b)=>cueFraction(narration,a)!-cueFraction(narration,b)!)[0];
    return cue?[{label:topic.label,cue}]:[];
  }).sort((a,b)=>cueFraction(narration,a.cue)!-cueFraction(narration,b.cue)!);
  if(!found.length)return [];
  const elements:BoardElement[]=[
    text("topic",55,85,"Plan your interview reply","blue","","lg"),
    text("blank",55,535,"Your idea: _____","ink","","md")
  ];
  for(const [i,part] of found.entries()){
    const y=165+i*73,c=colors[i%colors.length];
    elements.push(arrow("link-"+i,65,y-8,115,y-8,c,part.cue),
      text("idea-"+i,135,y,part.label,c,part.cue,"md"));
  }
  const pages=[page("Brainstorm · no model answer","",narration,elements)];
  return pages;
}
// The archive's comprehension narration uses Burmese question numbers rather
// than reading each English question verbatim. Only map numbers when the
// reviewed title identifies one exercise; never infer an answer from the key.
const questionNumbers = ["တစ်","နှစ်","သုံး","လေး","ငါး","ခြောက်","ခုနစ်","ရှစ်","ကိုး","ဆယ်"];
const questionMarker = /(?:နံပါတ်|မေးခွန်း)\s*(တစ်ဆယ်|တစ်|နှစ်|သုံး|လေး|ငါး|ခြောက်|ခုနစ်|ရှစ်|ကိုး|ဆယ်|[၁၂၃၄၅၆၇၈၉၀]+|[0-9]+)(?=\s|[။၊])/gu;
function questionNumber(value:string) {
  if(value==="တစ်ဆယ်")return 10;
  const n=questionNumbers.indexOf(value);
  return n>=0?n+1:Number(value.replace(/[၀-၉]/g,c=>String(c.charCodeAt(0)-0x1040)));
}
function exerciseHint(section:string,question:string,index:number) {
  if(section==="A")return [
    ["Meaning","Find a similar meaning"],
    ["Word class", index===6||index===7?"Verb form":index===2||index===4?"Plural noun / noun phrase":"Adjective"],
    ["Passage","Find the bold word"],
  ];
  if(section==="B")return [
    ["Context","Read before and after the blank"],
    ["Form","Check the word class and tense"],
    ["Choose","Use a word from Exercise A"],
  ];
  const q=question.toLowerCase();
  const structure=q.includes("difference")?"whereas / while":/^if\b/.test(q)?"If …, we should …":/^where\b/.test(q)?"Subject + verb + place":/^how\b/.test(q)?"by + verb-ing (if asking method)":/^why\b/.test(q)?"because + reason":/^who\b/.test(q)?"Person / group + verb":/^do you|^would you|^in your opinion/.test(q)?"Opinion + reason":"Subject + verb + relevant detail";
  return [["Understand","What is being asked?"],["Evidence","Find the relevant passage detail"],["Build an answer",structure]];
}
function questionPages(narration:string,support:Grade12BoardSupport):DrawingPage[] {
  const identifier=/\bExercise\s+([ABC])\b/i.exec(support.title)?.[1].toUpperCase();
  if(!identifier)return [];
  const questions=core.reading[identifier.charCodeAt(0)-65]?.questions;
  if(!questions)return [];
  const seen=new Set<number>();
  return Array.from(narration.matchAll(questionMarker)).flatMap(m=>{
    const index=questionNumber(m[1]);
    if(!Number.isInteger(index)||index<1||index>questions.length||seen.has(index))return [];
    const cue=exactCue(narration,{text:m[0],at:m.index!});
    if(!cue)return [];
    seen.add(index);
    const question=questions[index-1];
    const elements:BoardElement[]=[
      text("question",55,95,wrap(question,61),"blue","","md"),
      {type:"line",id:"underline",cue:"",x1:55,y1:230,x2:945,y2:230,color:"blue"},
    ];
    for(const [i,[label,hint]] of exerciseHint(identifier,question,index).entries()){
      const x=170+330*i,c=colors[i];
      elements.push({type:"rect",id:"step-box-"+i,cue,x:x-140,y:275,w:280,h:235,color:c},
        text("step-"+i,x,330,label,c,cue,"md","middle"),
        text("hint-"+i,x,390,wrap(hint,22),c,cue,"sm","middle"));
      if(i)elements.push(arrow("next-"+i,x-190,380,x-146,380,"orange",cue));
    }
    return [page(`Exercise ${identifier} · Question ${index}`,cue,narration,elements)];
  });
}

/** Reviewed stages and focus words can describe meaning even when a recording
 * paraphrases the textbook. Use a unique spoken cue, not invented timing. */
function focusPages(narration:string,support:Grade12BoardSupport,section:string):DrawingPage[]{
  const stageMatches=(support.progressiveStages??[]).flatMap(stage=>{
    const cue=anchor(narration,stage.anchor);
    return cue?[{cue,label:stage.title,detail:stage.notes[0]}]:[];
  });
  const focusMatches=support.focus.flatMap(value=>{
    const cue=anchor(narration,value);
    if(!cue)return [];
    const detail=support.notes.find(note=>note.includes(value));
    return [{cue,label:value,detail:detail??""}];
  });
  const matches=[...stageMatches,...focusMatches].sort((a,b)=>cueFraction(narration,a.cue)!-cueFraction(narration,b.cue)!);
  return matches.map(({cue,label,detail})=>{
    // Details are the matching reviewed board, not AI-invented translations.
    const main=wrap(label,50);
    const notes=wrap(detail,56).split("\n");
    const elements:BoardElement[]=[
      {type:"rect",id:"focus-box",cue,x:55,y:65,w:890,h:175,color:"blue"},
      text("focus",80,125,main,"blue",cue,"md"),
      arrow("explain",500,245,500,300,"orange",cue),
      text("prompt",65,345,section==="grammar"?"Meaning / why this form?":"Meaning / context in the passage","green",cue,"md"),
      ...(detail&&notes.length<=6?[text("reviewed",65,395,notes.join("\n"),"ink",cue,"sm")]:[
        text("reviewed",65,395,section==="grammar"?"Identify the form, then explain its purpose.":"Connect this phrase to the surrounding sentence.","ink",cue,"sm")]),
    ];
    return page(section==="grammar"?"Grammar reasoning":"Reading · teaching point",cue,narration,elements);
  });
}

/** Exact English terms in a spoken block; never dump the complete transcript.
 * A source-free scaffold is still useful when narration is entirely Burmese.
 * Writing does not display a completed model sentence or answer. */
function localScaffold(narration:string,support:Grade12BoardSupport,section:string):DrawingPage[]{
  const blocks=Array.from(narration.matchAll(/[^။\n]+[။]?/gu)).filter(m=>m[0].trim());
  const points: {cue:string;label:string}[]=[];
  // Keep the number of scenes manageable, but cover beginning/middle/end.
  const stride=Math.max(1,Math.ceil(blocks.length/6));
  for(let i=0;i<blocks.length;i+=stride){
    const block=blocks[i];
    const sentences=Array.from(block[0].matchAll(/[A-Za-z][A-Za-z'’ -]{1,48}/g))
      .map(m=>m[0].trim()).filter(v=>v.length>2 && v.split(/\s+/).length<=5);
    const term=section==="writing"?undefined:sentences.find(v=>anchor(block[0],v));
    // Unique cue for the actual block onset, not for an unrelated earlier word.
    const prefix=block[0].trimStart().slice(0,110);
    const cue=exactCue(narration,{text:prefix,at:block.index!+block[0].length-block[0].trimStart().length});
    if(!cue)continue;
    points.push({cue,label:term??(section==="writing"?"Your own idea":support.title)});
  }
  if(!points.length)return [];
  return points.map(({cue,label},i)=>{
    const steps=section==="writing"?[["Plan","What is the purpose?"],["Reason","Why is your idea useful?"],["Write","Use your own words: _____"]]:
      section==="grammar"?[["Form","Identify the subject and verb"],["Meaning","What does the form express?"],["Reason","Why this form here?"]]:
      [["Understand","What does this point mean?"],["Connect","Locate it in the passage"],["Check","Explain it in your own words"]];
    const elements:BoardElement[]=[text("topic",55,105,wrap(label,55),"blue",cue,"md")];
    for(const [j,[heading,hint]] of steps.entries()){
      const x=170+330*j,c=colors[j];
      elements.push({type:"rect",id:"box-"+j,cue,x:x-140,y:260,w:280,h:245,color:c},
        text("heading-"+j,x,320,heading,c,cue,"md","middle"),
        text("hint-"+j,x,390,wrap(hint,22),c,cue,"sm","middle"));
      if(j)elements.push(arrow("link-"+j,x-190,370,x-146,370,"orange",cue));
    }
    return page(section==="writing"?"Writing · guided planning":section==="grammar"?"Grammar · reasoning guide":"Reading · meaning and evidence",cue,narration,elements);
  });
}
/** Separate, explicitly selected reference view. Never auto-reveal future narration. */
export function labParagraphPages(paragraph:number):DrawingPage[]{
  const segments=grade12Unit1Lessons.reading.segments.filter(s=>s.paragraph===paragraph && /^p[0-9]+s[0-9]+$/.test(s.id));
  const lines=wrap(segments.map(s=>s.english).join(" "),79).split("\n").filter(Boolean);
  const pages:DrawingPage[]=[];
  for(let i=0;i<lines.length;i+=17)pages.push({
    title:"Paragraph "+paragraph,start:0,elements:[text("reference",55,72,lines.slice(i,i+17).join("\n"),"ink","","sm")]
  });
  return pages;
}

export function planTeachingLab(lesson:ReadingLesson,cursor:number,narration:string,support?:Grade12BoardSupport){
  if(!isTeachingLabPilot(lesson)||!support||spokenStepAt(lesson,cursor).narration!==narration)return null;
  const section=lesson.section??"reading";
  const readingResult=section==="reading"?reading(narration,support):null;
  const result=readingResult?{...readingResult,pages:questionPages(narration,support).length?questionPages(narration,support):readingResult.pages.length?readingResult.pages:grammar(narration,support)}:{pages:section==="grammar"?grammar(narration,support):writing(narration),paragraph:undefined};
  // Validate before deciding whether a match exists. If a specialized layout
  // fails geometry/cue checks, continue to the reviewed or scaffold planner.
  let pages=safePages(result.pages,narration);
  let mode:"section-specific"|"reviewed"|"guided"="section-specific";
  if(!pages.length&&section==="grammar"){pages=safePages(modalPages(narration),narration);}
  if(!pages.length&&section!=="writing"){pages=safePages(focusPages(narration,support,section),narration);mode="reviewed";}
  if(!pages.length){pages=safePages(localScaffold(narration,support,section),narration);mode="guided";}
  // Start with the lesson context, not a future point. Do not use wall time.
  if(pages.length&&pages[0].start>0) {
    const labels=section==="writing"?["Purpose","Brainstorm","Own words"]:section==="grammar"?["Form","Meaning","Reason"]:["Understand","Find evidence","Explain"];
    const elements:BoardElement[]=[text("context",55,90,wrap(support.title,48),"blue","","md")];
    labels.forEach((label,i)=>{
      const x=170+330*i,c=colors[i];
      elements.push({type:"rect",id:"opening-"+i,cue:"",x:x-140,y:270,w:280,h:100,color:c},text("opening-label-"+i,x,335,label,c,"","md","middle"));
      if(i)elements.push(arrow("opening-link-"+i,x-190,320,x-146,320,"orange",""));
    });
    pages.unshift(page("Lesson approach","",narration,elements));
  }
  return pages.length?{pages,paragraph:result.paragraph,mode}:null;
}
