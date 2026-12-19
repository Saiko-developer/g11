import { z } from "zod";
import type { BoardElement } from "./schema";
import { cueFraction } from "../chalk-timeline";
import { spokenStepAt, type ReadingLesson } from "../types";
import { chalkScene } from "../chalk-scene";
import { drawingSchema, validateNarrationCues } from "./validated";
import { readingCueSentences } from "../reading-cues";
import { openingBilingualSentence } from "../script-faithful-board";

/** Independent from stored whiteboard drafts. Only source narration and bundled curriculum. */
export type DrawingPage = { title: string; elements: BoardElement[]; start: number; startSeconds?:number };
export const followupSchema = z.object({
  title: z.string().trim().min(1).max(80),
  steps: z.array(z.string().trim().min(1).max(100)).min(1).max(3),
  question: z.string().trim().max(150).optional(),
  elements: drawingSchema.optional(),
}).strict();
export type FollowupBoard = z.infer<typeof followupSchema>;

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

export function lessonPages(lesson: ReadingLesson, cursor: number, narration: string): DrawingPage[] {
  const { segment, step } = spokenStepAt(lesson, cursor);
  const generated = lesson.chalkPages?.[cursor];
  if (generated && validateNarrationCues(generated, narration)) return generated.map(p=>({title:p.title,start:p.anchor?cueFraction(narration,p.anchor)??0:0,elements:p.elements}));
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
        const values = item.kind === "formula" ? item.parts.filter(x => !/^[+=→↔]$/.test(x)) : item.parts.map(x => x.text);
        if (values.length > 3) return [];
        // Formula operators must retain their actual meaning; only explicit arrows create a flow.
        const elements: BoardElement[] = [
          { type: "text", id: "formula", cue: item.anchors[0] ?? "", x: 500, y: 270, align: "middle", text: lines(item.kind === "formula" ? item.parts.join(" ") : values.join("  |  "), 37).join("\n"), size: "lg", color: "ink" },
          { type: "highlight", id: "underline", cue: item.anchors[0] ?? "", target: "formula", style: "underline", color: "orange" },
        ];
        return [{ title: explicit.title || lesson.title, start: Math.max(0, cueFraction(narration, item.anchors[0] ?? "") ?? 0), elements }];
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
      { type:"rect", id:"note-box-"+j, cue:q, x:60, y:145+j*220, w:880, h:205, color:j ? "green":"blue" },
      { type:"text",id:"point-"+j,cue:q,x:95,y:190+j*220,text:lines(q,48).slice(0,4).join("\n"),size:"md",color:"ink"},
    ])] });
  }
  return pages.length ? pages.sort((a,b)=>a.start-b.start) : [{ title: lesson.title, start: 0, elements: [{ type:"icon",id:"book",cue:"",name:"book",x:445,y:210,size:110,color:"green" }] }];
}
