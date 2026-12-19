import { z } from "zod";
import type { BoardElement } from "./schema";
import { cueFraction } from "../chalk-timeline";
import { spokenStepAt, type ReadingLesson } from "../types";
import { chalkScene } from "../chalk-scene";
import { drawingSchema, validateNarrationCues } from "./validated";
import { readingCueSentences } from "../reading-cues";
import { openingBilingualSentence } from "../script-faithful-board";

/** Independent from stored whiteboard drafts. Only source narration and bundled curriculum. */
export type DrawingPage = { title: string; elements: BoardElement[]; start: number; startSeconds?:number; anchor?:string; viewBox?: string };
export const followupSchema = z.object({
  title: z.string().trim().min(1).max(80),
  steps: z.array(z.string().trim().min(1).max(100)).min(1).max(3),
  question: z.string().trim().max(150).optional(),
  elements: drawingSchema.optional(),
}).strict();
export type FollowupBoard = z.infer<typeof followupSchema>;
/** A malformed optional diagram must not discard a valid spoken teaching flow. */
export function parseClassroomFollowup(raw: Record<string, unknown> | undefined, elements: unknown) {
  const basic = {title: raw?.title, steps: raw?.steps, question: raw?.question};
  const detailed = followupSchema.safeParse({...basic, elements});
  if (detailed.success && detailed.data.elements?.every(e=>e.cue === "")) return detailed;
  return followupSchema.safeParse(basic);
}

function lines(text: string, max = 46) {
  const tokens = /[\u1000-\u109f]/u.test(text) && typeof Intl.Segmenter !== "undefined"
    ? Array.from(new Intl.Segmenter("my", { granularity: "word" }).segment(text), s => s.segment)
    : text.match(/\S+\s*|\s+/gu) ?? [];
  const out: string[] = [];
  let line = "";
  for (const token of tokens) {
    if (line && (line + token).length > max) { out.push(line.trim()); line = ""; }
    line += token;
  }
  if (line.trim()) out.push(line.trim());
  return out;
}

function short(text: string, max = 95) {
  const value = text.trim();
  if (value.length <= max) return value;
  const pieces = lines(value, max - 2);
  return (pieces[0] || "").slice(0, max) + "…";
}

export function flowElements(steps: string[], cues: string[]): BoardElement[] {
  const result: BoardElement[] = [];
  steps.slice(0, 3).forEach((step, i) => {
    const x = 60 + i * 310, cue = cues[i] ?? "";
    if (i) result.push({ type: "arrow", id: "arrow-" + i, cue, x1: x - 52, y1: 275, x2: x - 8, y2: 275, color: "orange" });
    result.push({ type: "rect", id: "box-" + i, cue, x, y: 155, w: 260, h: 240, color: i === 0 ? "blue" : i === 1 ? "green" : "purple" });
    result.push({ type: "text", id: "label-" + i, cue, x: x + 130, y: 223, text: lines(short(step), 19).slice(0, 5).join("\n"), size: "sm", align: "middle", color: "ink" });
  });
  return result;
}
export function followupElements(board: FollowupBoard): BoardElement[] {
  return [
    ...(board.elements?.length ? board.elements : flowElements(board.steps, [])),
    ...(board.question ? [{ type: "text" as const, id: "question", cue: "", x: 60, y: 470, text: lines(board.question, 48).slice(0, 3).join("\n"), color: "orange" as const, size: "md" as const }] : []),
  ];
}

export function lessonPages(lesson: ReadingLesson, cursor: number, narration: string, portrait = false): DrawingPage[] {
  const { segment, step } = spokenStepAt(lesson, cursor);
  const generated = lesson.chalkPages?.[cursor];
  if (generated && validateNarrationCues(generated, narration)) return generated.map(p=>({title:p.title,anchor:p.anchor,start:p.anchor?cueFraction(narration,p.anchor)??0:0,elements:p.elements}));
  const archived=lesson.readingBoards?.[cursor]?.flatMap((cue):DrawingPage[]=>{
    if(cue.startSeconds===null)return [];
    const sentences=readingCueSentences(cue);
    if(!sentences.length)return [];
    return [{title:"Reading",start:0,startSeconds:cue.startSeconds,elements:sentences.slice(0,2).flatMap((sentence,i):BoardElement[]=>[
      {type:"text",id:"sentence-"+i,cue:"",x:60,y:65+i*275,text:lines(sentence.english,58).slice(0,4).join("\n"),size:"md",color:"ink"},
      {type:"line",id:"line-"+i,cue:"",x1:60,y1:168+i*275,x2:940,y2:168+i*275,color:"blue"},
      {type:"text",id:"meaning-"+i,cue:"",x:60,y:200+i*275,text:lines(sentence.translation,60).slice(0,3).join("\n"),size:"sm",color:"green"},
    ])}];
  });
  if(archived?.length)return archived;
  const explicit = chalkScene({ lesson, cursor, narration });
  if (explicit) {
    const pages = explicit.items.flatMap((item): DrawingPage[] => {
      if (item.kind === "formula" || item.kind === "parts") {
        const cue = item.anchors[0] ?? "";
        const start = Math.max(0, cueFraction(narration, cue) ?? 0);
        const elements: BoardElement[] = [];
        if (item.kind === "formula") {
          // Preserve the authored operators. A two-way relationship becomes
          // a two-way diagram; "+" remains an addition/combination sign.
          const formula = item.parts.join(" ");
          const pair = formula.split(/\s*(↔|→|=)\s*/u);
          if (pair.length === 5 && pair[1] === "→" && pair[3] === "→") {
            const values=[pair[0],pair[2],pair[4]], colors=["blue","green","purple"] as const;
            values.forEach((value,i)=>{
              const x=portrait?300:165+i*335, y=portrait?145+i*270:245;
              elements.push({type:"text",id:"concept-"+i,cue,x,y,text:lines(value,portrait?30:17).join("\n"),align:"middle",size:"lg",color:colors[i]},
                {type:"highlight",id:"concept-mark-"+i,cue,target:"concept-"+i,style:"underline",color:colors[i]});
              if(i<2)elements.push(portrait
                ? {type:"arrow",id:"concept-link-"+i,cue,x1:300,y1:y+90,x2:300,y2:y+195,color:"orange"}
                : {type:"arrow",id:"concept-link-"+i,cue,x1:x+120,y1:280,x2:x+215,y2:280,color:"orange"});
            });
            if (!portrait) elements.push({type:"icon",id:"referent-picture",cue,name:"person",x:450,y:400,size:100,color:"purple"});
          } else if (pair.length === 3 && pair[0].length < 65 && pair[2].length < 65) {
            const [left, operator, right] = pair;
            const leftX=portrait?300:245,rightX=portrait?300:755,leftY=portrait?120:230,rightY=portrait?385:230;
            elements.push(
              {type:"text",id:"left",cue,x:leftX,y:leftY,text:lines(left,portrait?30:22).join("\n"),align:"middle",size:"lg",color:"blue"},
              {type:"text",id:"right",cue,x:rightX,y:rightY,text:lines(right,portrait?30:22).join("\n"),align:"middle",size:"lg",color:"green"},
              {type:"highlight",id:"left-mark",target:"left",style:"underline",cue,color:"blue"},
              {type:"highlight",id:"right-mark",target:"right",style:"underline",cue,color:"green"},
            );
            if (operator === "↔") {
              elements.push(portrait?{type:"arrow",id:"right-arrow",cue,x1:280,y1:215,x2:280,y2:310,color:"purple"}:{type:"arrow",id:"right-arrow",cue,x1:413,y1:200,x2:587,y2:200,color:"purple"},
                portrait?{type:"arrow",id:"left-arrow",cue,x1:320,y1:310,x2:320,y2:215,color:"purple"}:{type:"arrow",id:"left-arrow",cue,x1:587,y1:235,x2:413,y2:235,color:"purple"});
            } else if (operator === "→") elements.push(portrait?{type:"arrow",id:"direction",cue,x1:300,y1:215,x2:300,y2:310,color:"purple"}:{type:"arrow",id:"direction",cue,x1:410,y1:220,x2:590,y2:220,color:"purple"});
            else elements.push({type:"text",id:"equals",cue,x:portrait?300:500,y:portrait?275:230,text:"=",align:"middle",size:"xl",color:"purple"});
            if (operator === "↔" && lesson.grade===10 && lesson.unit===1) elements.push(
              ...(portrait?[{type:"line" as const,id:"referent-link",cue,x1:300,y1:465,x2:300,y2:605,color:"purple" as const}]:[
                {type:"line" as const,id:"left-referent",cue,x1:245,y1:310,x2:465,y2:390,color:"blue" as const},
                {type:"line" as const,id:"right-referent",cue,x1:755,y1:310,x2:535,y2:390,color:"green" as const},
              ]),
              {type:"icon",id:"referent",cue,name:"person",x:portrait?245:455,y:portrait?610:385,size:portrait?110:90,color:"purple"},
              {type:"text",id:"same",cue,x:portrait?300:500,y:portrait?810:535,text:"Same referent",size:"md",align:"middle",color:"purple"},
            );
          } else {
            elements.push({type:"text",id:"formula",cue,x:500,y:260,text:lines(formula,36).join("\n"),align:"middle",size:"lg",color:"ink"},{type:"highlight",id:"underline",cue,target:"formula",style:"underline",color:"green"});
          }
        } else {
          // The actual sentence stays intact, including punctuation. The role
          // labels appear separately and teach how the sentence is composed.
          const sentence = item.parts.map(part=>part.text).join("");
          elements.push({type:"text",id:"sentence",cue,x:60,y:115,text:lines(sentence,46).join("\n"),size:"lg",color:"ink"});
          const meaningful=item.parts.filter(part=>part.label && part.text.trim()).slice(0,3);
          meaningful.forEach((part,i)=>{
            const x=180+i*320, color=part.role==="appositive"?"green":part.role==="verb"?"purple":"blue";
            elements.push(
              {type:"text",id:"part-"+i,cue:part.text,x,y:315,text:lines(part.text.trim(),17).join("\n"),align:"middle",size:"md",color},
              {type:"highlight",id:"mark-"+i,target:"part-"+i,style:"underline",cue:part.text,color},
              {type:"arrow",id:"label-arrow-"+i,cue:part.text,x1:x,y1:350,x2:x,y2:390,color},
              {type:"text",id:"label-"+i,cue:part.text,x,y:425,text:lines(part.label!,23).join("\n"),align:"middle",size:"sm",color},
            );
          });
        }
        return [{ title: explicit.title || lesson.title, start, elements, ...(portrait && item.kind==="formula" && elements.some(e=>e.id==="right"||e.id==="concept-1") ? {viewBox:"0 0 600 900"} : {}) }];
      }
      return [];
    });
    if (pages.length) return pages.sort((a,b) => a.start-b.start);
  }
  const source = lesson.existingAudio ? openingBilingualSentence(narration)?.english ?? "" : segment?.english?.trim() ?? "";
  // Avoid displaying an entire oral script. Only concise exact excerpts, never invented answers.
  const quotes = narration.split(/(?<=[။!?])\s*|(?<=\.)\s+|\n+/u).map(x => x.trim()).filter(x => x.length >= 4 && x.length <= 120);
  const selected = [...new Set(quotes)].filter(q => q !== source).slice(0, 8);
  if (!selected.length) {
    // Exact script excerpts rather than a blank board for long spoken paragraphs.
    const phrases=lines(narration,70).filter(q=>q.length>=4);
    selected.push(...phrases.filter((_,i)=>i%3===0).slice(0,6));
  }
  const pages: DrawingPage[] = [];
  if (source && source.length <= 170 && lesson.section !== "writing") {
    pages.push({ title: step === "translation" ? "Meaning" : "Lesson example", start: 0, elements: [
      { type: "icon", id: "book", cue: "", name: "book", x: 60, y: 65, size: 80, color: "blue" },
      { type: "text", id: "example", cue: "", x: 165, y: 110, text: lines(source, 48).slice(0, 4).join("\n"), size: "lg", color: "ink" },
      ...(step === "translation" && segment?.translation && segment.translation.length < 140 ? [
        { type: "arrow" as const, id: "meaning-arrow", cue: segment.translation, x1: 500, y1: 265, x2: 500, y2: 325, color: "orange" as const },
        { type: "text" as const, id: "meaning", cue: segment.translation, x: 90, y: 390, text: lines(segment.translation, 48).slice(0, 4).join("\n"), size: "md" as const, color: "green" as const },
      ] : []),
    ] });
  }
  for (let i = 0; i < selected.length; i += 2) {
    const group = selected.slice(i, i + 2);
    const showSource=source && source.length<=170&&lesson.section!=="writing";
    pages.push({ title: lesson.section === "writing" ? "Writing guidance" : "Teaching points", start: cueFraction(narration, group[0]) ?? (i===0?0:1), elements: [
      ...(showSource?[{type:"text" as const,id:"source",cue:"",x:60,y:55,text:lines(source,60).slice(0,3).join("\n"),size:"sm" as const,color:"blue" as const}]:[]),
      ...group.flatMap((q,j):BoardElement[]=>[
      { type:"circle", id:"point-marker-"+j, cue:q, cx:70, cy:185+j*205, r:13, fill:true, color:j ? "green":"blue" },
      { type:"text",id:"point-"+j,cue:q,x:108,y:190+j*205,text:lines(q,48).slice(0,4).join("\n"),size:"md",color:"ink"},
    ])] });
  }
  return pages.length ? pages.sort((a,b)=>a.start-b.start) : [{ title: lesson.title, start: 0, elements: [{ type:"icon",id:"book",cue:"",name:"book",x:445,y:210,size:110,color:"green" }] }];
}
