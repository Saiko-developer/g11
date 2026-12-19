/**
 * Teaching Lab V2 pilot: plan scenes from the exact published narration and
 * the matching teacher-reviewed support. No new script, speech or database writes.
 * The existing Chalk geometry and audio clock render these plans.
 */
import { getReadingPhraseTranslation } from "@/data/grade12/reading-phrase-translations";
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

type Annotation = {en:string;my:string};
const annotatedParagraphs = Array.from({length:6},(_,i)=>({
  paragraph:i+1,
  sentences:getReadingPhraseTranslation(1,i+1)?.flatMap(g=>g) ?? [],
}));
function reading(narration:string) {
  const pages:DrawingPage[]=[];
  let paragraph:number|undefined;
  for(const group of annotatedParagraphs)for(const sentence of group.sentences){
    const spoken=locate(narration,sentence.map(p=>p.en).join(" "));
    if(!spoken)continue;
    const sentenceCue=exactCue(narration,spoken);
    if(!sentenceCue)continue;
    paragraph??=group.paragraph;
    // Only display phrases from a matched complete textbook sentence.
    let from=spoken.at;
    const pairs:{phrase:Annotation;cue:string}[]=[];
    for(const phrase of sentence){
      const found=locate(narration,phrase.en,from);
      if(!found || found.at+found.text.length>spoken.at+spoken.text.length)break;
      from=found.at+found.text.length;
      const cue=exactCue(narration,found);
      if(cue)pairs.push({phrase,cue});
    }
    for(let i=0;i<pairs.length;i+=3){
      const groupPairs=pairs.slice(i,i+3);
      const elements:BoardElement[]=[text("heading",55,65,"English phrase → မြန်မာအဓိပ္ပာယ်","blue","","md")];
      for(const [j,{phrase,cue}] of groupPairs.entries()){
        const y=160+j*145,c=colors[j];
        elements.push(text("en-"+j,55,y,wrap(phrase.en,27),c,cue),arrow("link-"+j,445,y-8,525,y-8,c,cue),text("my-"+j,550,y,wrap(phrase.my,25),c,cue,"sm"));
      }
      pages.push(page("Phrase by phrase · Paragraph "+group.paragraph,groupPairs[0].cue,narration,elements));
    }
    // Full bilingual meaning when the matching sentence and Burmese translation
    // occur in the recording. Use the approved curriculum translation as source.
    const canonical=grade12Unit1Lessons.reading.segments.find(seg=>words(seg.english).join(" ").toLowerCase()===words(sentence.map(p=>p.en).join(" ")).join(" ").toLowerCase());
    if(canonical?.translation){
      const cue=anchor(narration,canonical.translation);
      if(cue && cueFraction(narration,cue)!>cueFraction(narration,sentenceCue)!){
        pages.push(page("Sentence meaning",cue,narration,[
          text("source",55,95,wrap(canonical.english,48),"blue","","md"),
          arrow("meaning",500,245,500,300,"orange",cue),
          text("translation",55,355,wrap(canonical.translation,47),"green",cue,"sm"),
        ]));
      }
    }
  }
  return {pages,paragraph};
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
const writingTopics: {label:string;terms:string[]}[]=[
  {label:"Opening / greeting",terms:["greeting","opening","introduction","နှုတ်ဆက်","အစပိုင်း","စာအစ"]},
  {label:"Dress / appearance",terms:["formal clothes","dress","clothes","အဝတ်အစား","ဝတ်စုံ"]},
  {label:"Interview behaviour",terms:["behaviour","behavior","knock","အပြုအမူ","တံခါးခေါက်"]},
  {label:"Prepare beforehand",terms:["preparation","prepare","responsibilities","ကြိုတင်ပြင်ဆင်","ကြိုတင်လေ့လာ"]},
  {label:"Closing / encouragement",terms:["closing","conclusion","အဆုံးသတ်","အားပေး"]},
];
function writing(narration:string):DrawingPage[]{
  const found=writingTopics.flatMap(topic=>{
    const cues=topic.terms.map(t=>anchor(narration,t)).filter((c):c is string=>!!c);
    const cue=cues.sort((a,b)=>cueFraction(narration,a)!-cueFraction(narration,b)!)[0];
    return cue?[{label:topic.label,cue}]:[];
  }).sort((a,b)=>cueFraction(narration,a.cue)!-cueFraction(narration,b.cue)!);
  if(!found.length)return [];
  const pages:DrawingPage[]=[];
  for(let i=0;i<found.length;i+=3){
    const group=found.slice(i,i+3);
    const elements:BoardElement[]=[{type:"rect",id:"center",cue:"",x:275,y:55,w:450,h:100,color:"blue"},
      text("topic",500,120,"Plan your interview reply","blue","","md","middle")];
    for(const [j,part] of group.entries()){
      const x=170+330*j,c=colors[j];
      elements.push(arrow("link-"+j,500,155,x,260,c,part.cue),
        {type:"rect",id:"branch-"+j,cue:part.cue,x:x-140,y:270,w:280,h:200,color:c},
        text("idea-"+j,x,325,wrap(part.label,18),c,part.cue,"md","middle"),
        text("blank-"+j,x,430,"Your idea: _____",c,part.cue,"sm","middle"));
    }
    pages.push(page("Brainstorm · no model answer",group[0].cue,narration,elements));
  }
  return pages;
}
/** Separate, explicitly selected reference view. Never auto-reveal future narration. */
export function labParagraphPages(paragraph:number):DrawingPage[]{
  const segments=grade12Unit1Lessons.reading.segments.filter(s=>s.paragraph===paragraph && /^p[0-9]+s[0-9]+$/.test(s.id));
  return segments.flatMap((s,i)=>[
    {value:s.english,language:"English",color:"blue" as const},
    {value:s.translation,language:"Burmese",color:"green" as const},
  ].flatMap(({value,language,color})=>{
    const lines=wrap(value,48).split("\n");
    const out:DrawingPage[]=[];
    for(let j=0;j<lines.length;j+=8)out.push({
      title:`Paragraph ${paragraph} · Sentence ${i+1}/${segments.length} · ${language}`,
      start:0,elements:[text("reference",60,100,lines.slice(j,j+8).join("\n"),color,"","sm")]
    });
    return out;
  }));
}

export function planTeachingLab(lesson:ReadingLesson,cursor:number,narration:string,support?:Grade12BoardSupport){
  if(!isTeachingLabPilot(lesson)||!support||spokenStepAt(lesson,cursor).narration!==narration)return null;
  const section=lesson.section??"reading";
  const readingResult=section==="reading"?reading(narration):null;
  const result=readingResult?{...readingResult,pages:readingResult.pages.length?readingResult.pages:grammar(narration,support)}:{pages:section==="grammar"?grammar(narration,support):writing(narration),paragraph:undefined};
  const pages=safePages(result.pages,narration);
  // Start with the lesson context, not a future point. Do not use wall time.
  if(pages.length&&pages[0].start>0)pages.unshift(page("Listen for the teaching point","",narration,[text("context",60,120,wrap(support.title,48),"blue","","md")]));
  return pages.length?{pages,paragraph:result.paragraph}:null;
}
