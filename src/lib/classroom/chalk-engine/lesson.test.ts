import { describe, expect, it } from "vitest";
import { generatedPagesSchema, validateNarrationCues } from "./validated";
import { followupElements, lessonPages, followupSchema } from "./lesson";
import { getUnitLesson } from "../unit-course";
import { spokenStepAt } from "../types";
import { shapeOf } from "./shapes";
import { visualTimeline, visibleAt } from "../chalk-timeline";

describe("Chalk drawing engine",()=>{
  it("renders real geometric strokes and exact narration timing",()=>{
    const el={id:"a",type:"arrow" as const,cue:"next point",x1:100,y1:150,x2:400,y2:150};
    const shape=shapeOf(el,()=>undefined);
    expect(shape.strokes.length).toBeGreaterThan(1);
    const timed=visualTimeline([{el,anchors:[el.cue]}],"First rule then next point",20);
    expect(visibleAt(timed,0)[0].visible).toBe(false);
    expect(visibleAt(timed,20)[0].progress).toBe(1);
  });
  it("generates a new board without any old whiteboard drafts",()=>{
    const lesson=getUnitLesson(10,1,"reading")!;
    const pages=lessonPages(lesson,0,lesson.segments[0].english);
    expect(pages[0].elements.some(el=>el.type==="text")).toBe(true);
  });
  it("draws apposition as a shared semantic relationship rather than a note box",()=>{
    const lesson=getUnitLesson(10,1,"grammar")!;
    const pages=lessonPages(lesson,0,spokenStepAt(lesson,0).narration);
    expect(pages.some(page=>page.elements.some(el=>el.type==="arrow"))).toBe(true);
    expect(pages.some(page=>page.elements.some(el=>el.type==="icon"&&el.name==="person"))).toBe(true);
    const portrait=lessonPages(lesson,0,spokenStepAt(lesson,0).narration,true);
    expect(portrait.some(page=>page.viewBox==="0 0 600 900")).toBe(true);
    expect(portrait.some(page=>page.elements.some(el=>el.type==="arrow"&&el.x1===el.x2))).toBe(true);
  });
  it("validates unique cues and rejects invalid geometry or arbitrary path payloads",()=>{
    const pages=generatedPagesSchema.parse([{title:"Rule",anchor:"",elements:[{id:"x",type:"text",cue:"subject",x:50,y:80,text:"Subject"}]}]);
    expect(validateNarrationCues(pages,"A subject starts a sentence")).toBe(true);
    expect(validateNarrationCues(pages,"subject subject")).toBe(false);
    expect(generatedPagesSchema.safeParse([{title:"Bad",anchor:"",elements:[{id:"a",type:"arrow",cue:"",x1:-1,y1:0,x2:100,y2:0}]}]).success).toBe(false);
    expect(generatedPagesSchema.safeParse([{title:"Bad",anchor:"",elements:[{id:"a",type:"highlight",cue:"",target:"missing",style:"box"}]}]).success).toBe(false);
  });
  it("turns a live reply into a drawing and keeps a knowledge check",()=>{
    const board=followupSchema.parse({title:"Meaning",steps:["Subject","Verb","Object"],question:"Which part is the verb?"});
    const elements=followupElements(board);
    expect(elements.filter(el=>el.type==="arrow")).toHaveLength(2);
    expect(elements.at(-1)?.id).toBe("question");
  });
});
