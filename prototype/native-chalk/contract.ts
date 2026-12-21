import { clipSchema, type Clip } from "./schema";
import { cueFraction } from "./timeline";
const allowed = new Set(["text","line","arrow","brace","highlight","rect","curve"]);
export function validate(input:unknown):Clip {
 const clip=clipSchema.parse(input);
 if(!clip.title.trim() || clip.segments.length<1 || clip.segments.length>6 || !clip.segments[0].newBoard) throw Error("Invalid segment count or first board");
 const ids=new Set<string>(), board=new Set<string>();
 for(const [si,s] of clip.segments.entries()){
   if(s.newBoard){board.clear(); if(!s.boardTitle?.trim() || !s.boardPlan?.trim()) throw Error("Missing board plan")}
   if(!s.narration.trim() || s.narration.length>360 || !/[\u1000-\u109f]/u.test(s.narration) || s.elements.length>8 || (s.newBoard && !s.elements.length)) throw Error("Invalid narration or drawing count");
   let previous=-1;
   for(const [ei,e] of s.elements.entries()){
     const f=cueFraction(s.narration,e.cue);
     const where=`segments.${si}.elements.${ei}`;
     if(f===null)throw Error("Cue not found: "+where);
     if(f<previous)throw Error("Cue out of order: "+where);
     if(!e.id.trim()||ids.has(e.id))throw Error("Missing or duplicate ID: "+where);
     if(!allowed.has(e.type))throw Error("Unsupported drawing type: "+where);
     previous=f;
     if(e.type==="highlight" && !board.has(e.target)) throw Error("Highlight target not on current board");
     const coords=e as Record<string,unknown>;
     for(const k of ["x","x1","x2"]) if(typeof coords[k]==="number" && (coords[k]<40||coords[k]>960)) throw Error("X out of bounds");
     for(const k of ["y","y1","y2"]) if(typeof coords[k]==="number" && (coords[k]<40||coords[k]>570)) throw Error("Y out of bounds");
     if(e.type==="rect" && (e.w<=0||e.h<=0||e.x+e.w>960||e.y+e.h>570)) throw Error("Rectangle out of bounds");
     if(e.type==="text"){
       const size={sm:22,md:28,lg:36,xl:48}[e.size??"md"];
       const lines=e.text.split(/\n|\\n/);
       const w=Math.max(...lines.map(l=>[...l].length*size*.55));
       const left=e.x-(e.align==="middle"?w/2:e.align==="end"?w:0);
       if(left<35||left+w>970||e.y+(lines.length-1)*size*1.3>570) throw Error("Text exceeds safe area");
     }
     ids.add(e.id);board.add(e.id);
   }
 }
 return clip;
}
