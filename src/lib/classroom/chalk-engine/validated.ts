import { z } from "zod";
import { elementSchema } from "./schema";
import { cueFraction } from "../chalk-timeline";

export const drawingSchema = z.array(elementSchema).min(1).max(14).superRefine((elements, ctx) => {
  const seen = new Set<string>();
  for (const el of elements) {
    const invalid = () => ctx.addIssue({code:"custom",message:"Invalid drawing element: "+el.id});
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(el.id) || seen.has(el.id) || el.cue.length>180) invalid();
    // Keep arbitrary vector paths out of model output. Supported geometric primitives are sufficient.
    if (el.type==="sketch") invalid();
    if (el.type==="highlight" && !seen.has(el.target)) invalid();
    for (const [key,value] of Object.entries(el)) {
      if (typeof value==="number" && (!Number.isFinite(value) || Math.abs(value)>1000)) invalid();
      if (typeof value==="string" && value.length>200) invalid();
      if (["x","x1","x2","cx"].includes(key) && typeof value==="number" && (value<0 || value>1000)) invalid();
      if (["y","y1","y2","cy"].includes(key) && typeof value==="number" && (value<0 || value>600)) invalid();
      if (["w","h","r","rx","ry","size"].includes(key) && typeof value==="number" && value<=0) invalid();
    }
    if (el.type==="path" && (el.points.length>40 || el.points.some(p=>p.length!==2 || p[0]<0 || p[0]>1000 || p[1]<0 || p[1]>600))) invalid();
    if (el.type==="bars" && (el.values.length<2 || el.values.length>7 || el.values.some(v=>!Number.isFinite(v)||v<0||v>1e6) || (el.labels?.length??0)>7)) invalid();
    seen.add(el.id);
  }
});
const generatedPageSchema=z.object({title:z.string().trim().min(1).max(80),anchor:z.string().max(180),elements:drawingSchema}).strict();
export const generatedPagesSchema=z.array(generatedPageSchema).min(1).max(6);
// An exercise may cover up to ten distinct questions. This is a separate
// review schema; legacy AI scenes keep their original six-page limit.
export const directorPagesSchema=z.array(generatedPageSchema).min(1).max(12);
export type GeneratedPages=z.infer<typeof generatedPagesSchema>;
export function validateNarrationCues(pages:GeneratedPages,narration:string) {
  if(pages[0]?.anchor!=="")return false;
  let last=-1;
  return pages.every(page=>{
    const pos=page.anchor?cueFraction(narration,page.anchor):0;
    if(pos===null || pos<last) return false;
    last=pos;
    return page.elements.every(el=>!el.cue || cueFraction(narration,el.cue)!==null);
  });
}
