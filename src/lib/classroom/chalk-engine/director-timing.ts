import { z } from "zod";
import { cueClock, cueFraction, type ReviewedCue } from "../chalk-timeline";
import type { GeneratedPages } from "./validated";

export const directorTimingSchema=z.object({
  duration:z.number().finite().positive().max(7200),
  marks:z.array(z.object({anchor:z.string().min(1).max(180),startSeconds:z.number().finite().min(0)}).strict()).max(180),
}).strict();
export type DirectorTiming=z.infer<typeof directorTimingSchema>;

export function directorCues(pages:GeneratedPages,narration:string){
  const cues=new Map<string,string>();
  for(const page of pages){
    if(page.anchor)cues.set(page.anchor,page.title);
    for(const e of page.elements)if(e.cue&&!cues.has(e.cue))cues.set(e.cue,e.type==="text"?e.text:page.title+" · "+e.type);
  }
  return [...cues].map(([anchor,label])=>({anchor,label,fraction:cueFraction(narration,anchor)}))
    .filter((v):v is {anchor:string;label:string;fraction:number}=>v.fraction!==null)
    .sort((a,b)=>a.fraction-b.fraction)
    .filter((v,i,sorted)=>i===0||v.fraction!==sorted[i-1].fraction);
}
export function timingIssues(timing:DirectorTiming,pages:GeneratedPages,narration:string,recordedDuration?:number|null){
  const issues:string[]=[];
  if(recordedDuration!==undefined && (!recordedDuration||Math.abs(recordedDuration-timing.duration)>0.75))
    issues.push("Timing duration must match the approved MP3");
  const allowed=new Map(directorCues(pages,narration).map(c=>[c.anchor,c.fraction]));
  let previous=-1,seconds=-1;
  for(const m of timing.marks){
    const f=allowed.get(m.anchor);
    if(f===undefined||f<=previous||m.startSeconds<=seconds||m.startSeconds>=timing.duration||
      (f===0&&m.startSeconds!==0)||(f>0&&m.startSeconds===0)){
      issues.push("Timing cues must be unique, in narration order and within the recording");break;
    }
    previous=f;seconds=m.startSeconds;
  }
  return issues;
}
/** When custom marks exist use them, not conflicting legacy marks. */
export function directorReviews(timing:DirectorTiming|undefined,duration:number,legacy:readonly ReviewedCue[]=[]):readonly ReviewedCue[]{
  return timing&&timing.marks.length&&Math.abs(timing.duration-duration)<=0.75?timing.marks:legacy;
}
export function timingRows(pages:GeneratedPages,narration:string,duration:number,timing?:DirectorTiming,legacy:readonly ReviewedCue[]=[]){
  const clock=cueClock(narration,duration,directorReviews(timing,duration,legacy));
  return directorCues(pages,narration).map(c=>({...c,seconds:clock(c.anchor)??0,reviewed:timing?.marks.some(m=>m.anchor===c.anchor)??false}));
}
