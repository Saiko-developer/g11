import { z } from "zod";
import { directorTimingSchema, timingIssues } from "./director-timing";
import { directorPagesSchema } from "./validated";
import { chalkQualityIssues } from "./director";
import { buildGrade12BoardLesson } from "../grade12-board-lesson";
import { planTeachingLab } from "./lab-planner";
import type { Grade12BoardSupport } from "../grade12-board";
import { grade12Unit1Lessons } from "@/data/classroom/grade12-unit1";
import { cueFraction } from "../chalk-timeline";
import { forbiddenGrade12Speech } from "../grade12-narration";
import { TEACHING_CLIP_MAX } from "../teaching-script";

export const directorSkill = z.enum(["reading","grammar","writing"]);
export type DirectorSkill = z.infer<typeof directorSkill>;
export const directorMode = z.enum(["whiteboard","complete"]);
export const directorDraftSchema = z.object({
  narration:z.string().min(1).max(24000),
  pages:directorPagesSchema,
  timing:directorTimingSchema.optional(),
}).strict();
export type DirectorDraft=z.infer<typeof directorDraftSchema>;
const normalize=(s:string)=>s.replace(/\s+/g," ").trim().toLowerCase();

export function directorIssues(draft:DirectorDraft,skill:DirectorSkill,original:string,mode:z.infer<typeof directorMode>){
  const issues=chalkQualityIssues(draft.pages,draft.narration);
  if(draft.timing){if(mode!=="whiteboard")issues.push("Timing requires an existing approved MP3");else issues.push(...timingIssues(draft.timing,draft.pages,draft.narration));}
  if(mode==="complete"&&(draft.narration.length>TEACHING_CLIP_MAX||forbiddenGrade12Speech.test(draft.narration)))issues.push("Use plain spoken text within the Audio Manager script limit, without special punctuation");
  if(mode==="complete"&&draft.narration===original)issues.push("Complete lesson must contain a new narration; use whiteboard-only mode to keep the old script");
  if(mode==="whiteboard"&&draft.narration!==original)issues.push("Whiteboard-only mode must keep the exact approved narration");
  if(!/[\u1000-\u109f]/u.test(draft.narration)&&/[\u1000-\u109f]/u.test(original))issues.push("Keep the Burmese teacher narration");
  // Full textbook sentences already spoken in this clip must not be rewritten.
  if(skill==="reading"){
    for(const s of grade12Unit1Lessons.reading.segments.filter(s=>/^p\d+s\d+$/.test(s.id))){
      if(!normalize(original).includes(normalize(s.english)))continue;
      if(!normalize(draft.narration).includes(normalize(s.english)))issues.push("Preserve original English sentence: "+s.english);
      const visible=draft.pages.some(p=>normalize(p.elements.filter(e=>e.type==="text").map(e=>e.type==="text"?e.text:"").join(" ")).includes(normalize(s.english)));
      if(!visible)issues.push("Show the complete original English sentence on one board: "+s.english);
    }
  }
  if(draft.pages.length>6 && (skill!=="reading"||!draft.pages.every(p=>/^Exercise [ABC] · Question \d+$/.test(p.title))))issues.push("Only distinct comprehension questions may use more than six boards");
  for(const p of draft.pages){
    if(p.elements.some(e=>["icon","sketch","axes","bars"].includes(e.type)))issues.push("Use minimal language-teaching marks, not illustrations");
    if(skill==="reading"&&p.elements.filter(e=>e.type==="text"&&/[\u1000-\u109f]/u.test(e.text)).length>1)issues.push("Keep Burmese translation in narration, not a bilingual table");
  }
  return [...new Set(issues)];
}

export function localDirectorDraft(skill:DirectorSkill,clip:string,narration:string,support:Grade12BoardSupport):DirectorDraft|null{
  const lesson=buildGrade12BoardLesson(1,skill,support.title,"director-preview",[{id:clip,text:narration,support}]);
  const result=planTeachingLab(lesson,0,narration,support);
  if(!result)return null;
  // Retain meaningful question/idea changes; no introductory filler page.
  const pages=result.pages.filter(p=>p.title!=="Lesson approach").map((p,i)=>({
    title:p.title,anchor:i===0?"":p.anchor??"",
    elements:p.elements.slice().sort((a,b)=>(a.cue?cueFraction(narration,a.cue)??0:0)-(b.cue?cueFraction(narration,b.cue)??0:0)),
  }));
  const parsed=directorDraftSchema.safeParse({narration,pages});
  if(parsed.success&&!directorIssues(parsed.data,skill,narration,"whiteboard").length)return parsed.data;
  // A long multi-question recording may need more than the persisted scene
  // schema permits. Keep a compact, explicitly guided overview instead of
  // silently dropping specific questions or inventing a visual mapping.
  const cue=narration.match(/[\u1000-\u109f][^။\n]{10,70}/u)?.[0];
  if(!cue||cueFraction(narration,cue)===null)return null;
  const labels=skill==="reading"?["Read the question","Find passage evidence","Explain in your own words"]:skill==="grammar"?["Identify the form","Explain the meaning","Check the reason"]:["Brainstorm","Organize ideas","Write in your own words"];
  const fallback=directorDraftSchema.parse({narration,pages:[{title:"Guided review",anchor:"",elements:[
    {id:"title",type:"text",x:55,y:90,text:support.title.slice(0,65),size:"md",color:"blue",cue:""},
    ...labels.map((label,i)=>({id:"step-"+i,type:"text" as const,x:55,y:225+i*100,text:label,size:"lg" as const,color:"ink" as const,cue})),
  ]}]});
  return directorIssues(fallback,skill,narration,"whiteboard").length?null:fallback;
}
