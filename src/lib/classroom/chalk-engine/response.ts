import { jsonrepair } from "jsonrepair";
import { cueFraction } from "../chalk-timeline";
import { generatedPagesSchema, type GeneratedPages } from "./validated";
import { chalkQualityIssues } from "./director";
import { shapeOf } from "./shapes";
import type { BoardElement } from "./schema";

export type ChalkCue = { id: string; phrase: string; fraction: number };

/** Select exact, unique short phrases spanning the recording. The model selects
 * ids, rather than retyping Burmese text or inventing a timestamp. */
export function chalkCueCatalog(narration: string): ChalkCue[] {
  const source=narration.normalize("NFC").replace(/\s+/gu," ").trim();
  if(!source)return [];
  const boundaries=typeof Intl.Segmenter==="function"
    ? Array.from(new Intl.Segmenter("my",{granularity:"word"}).segment(source),s=>s.index)
    : Array.from(source.matchAll(/\S+/gu),m=>m.index!);
  boundaries.push(source.length);
  const result:ChalkCue[]=[];
  const step=Math.max(1,Math.ceil((boundaries.length-1)/28));
  for(let i=0;i<boundaries.length-1;i+=step){
    const start=boundaries[i];
    if(!source.slice(start).trim())continue;
    const ends=boundaries.slice(i+1).filter(end=>end-start<=150);
    const choices=ends.filter(end=>end-start>=24).sort((a,b)=>Math.abs(a-start-65)-Math.abs(b-start-65));
    for(const end of [...choices,...ends.reverse()]){
      const phrase=source.slice(start,end).trim();
      const fraction=cueFraction(narration,phrase);
      if(fraction===null || result.some(c=>c.fraction===fraction))continue;
      result.push({id:"C"+(result.length+1),phrase,fraction});break;
    }
  }
  return result;
}

export class ChalkResponseError extends Error {
  constructor(public readonly reason:string){super(reason);this.name="ChalkResponseError";}
}
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const optional=new Set(["color","align","size","dashed","label","fill","smooth","closed","xLabel","yLabel","bend","head","labels","highlight"]);
const numbers=new Set(["x","y","x1","x2","y1","y2","cx","cy","w","h","r","rx","ry","bend","highlight"]);
const validNumber=(v:unknown)=>typeof v==="string"&&/^-?\d+(?:\.\d+)?$/.test(v.trim());

function translate(el:BoardElement,dx:number,dy:number):BoardElement {
  const next={...el} as Record<string,unknown>;
  for(const k of ["x","x1","x2","cx"])if(typeof next[k]==="number")next[k]+=dx;
  for(const k of ["y","y1","y2","cy"])if(typeof next[k]==="number")next[k]+=dy;
  if(el.type==="path")next.points=el.points.map(([x,y])=>[x+dx,y+dy]);
  return next as BoardElement;
}

/** Repair representation/order only; never synthesize a cue, text, rule, or
 * an incomplete page. A whole-page translation preserves relationships. */
export function repairChalkResponse(content:string,narration:string,catalog=chalkCueCatalog(narration)):{pages:GeneratedPages;repaired:boolean} {
  const text=content.trim().replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,"").trim();
  if(!text||text.length>120000||!text.startsWith("{")||!text.endsWith("}"))throw new ChalkResponseError("Incomplete or oversized JSON object");
  let raw:unknown, repaired=text!==content.trim();
  try{raw=JSON.parse(text);}catch{
    try{raw=JSON.parse(jsonrepair(text));repaired=true;}catch{throw new ChalkResponseError("Invalid JSON syntax");}
  }
  if(!record(raw)||!Array.isArray(raw.pages)||raw.pages.length<1||raw.pages.length>6)throw new ChalkResponseError("Expected 1–6 complete drawing pages");
  const resolve=(value:unknown):unknown=>{
    if(typeof value!=="string")return value;
    const cue=catalog.find(c=>c.id===value.trim());
    if(cue)return cue.phrase;
    return value.trim();
  };
  const normalized=raw.pages.map((p,i)=>{
    if(!record(p)||!Array.isArray(p.elements))return p;
    // Permit the explicit first-page start marker; later pages must be timed.
    const anchor=i===0&&p.anchor==="START"?"":resolve(p.anchor);
    const elements=p.elements.map(e=>{
      if(!record(e))return e;
      const next={...e,cue:e.cue==="START"?"":resolve(e.cue)};
      for(const [key,value] of Object.entries(next)){
        if(value===null&&optional.has(key)){delete (next as Record<string,unknown>)[key];repaired=true;}
        else if((numbers.has(key)||key==="size"&&e.type==="icon")&&validNumber(value)){(next as Record<string,unknown>)[key]=Number(value);repaired=true;}
      }
      return next;
    });
    return {...p,anchor,elements};
  });
  // Sort known cues before schema validation so highlights may be restored to
  // their proper order. Never move a highlight ahead of its visible target.
  const ordered=normalized.map(p=>{
    if(!record(p)||!Array.isArray(p.elements)||!p.elements.every(record))return p;
    const original=p.elements;
    const pos=(e:Record<string,unknown>)=>typeof e.cue==="string"&&(e.cue===""||cueFraction(narration,e.cue)!==null)
      ? e.cue===""?-1:cueFraction(narration,e.cue)! : Infinity;
    const elements=[...original].sort((a,b)=>pos(a)-pos(b));
    if(elements.some((e,i)=>e!==original[i]))repaired=true;
    // At identical cue times only, ensure referenced targets precede highlights.
    for(let i=0;i<elements.length;i++){
      const el=elements[i]; if(el.type!=="highlight")continue;
      const target=elements.findIndex(e=>e.id===el.target&&e.type!=="highlight");
      if(target>i&&pos(elements[target])===pos(el)){const [item]=elements.splice(i,1);elements.splice(target,0,item);repaired=true;i--;}
    }
    return {...p,elements};
  });
  const parsed=generatedPagesSchema.safeParse(ordered);
  if(!parsed.success)throw new ChalkResponseError("Drawing schema mismatch (page, element type, field or coordinate)");
  let pages=parsed.data;
  pages=pages.map(page=>{
    const boxes=page.elements.map(el=>shapeOf(el,id=>page.elements.find(e=>e.id===id)).bbox);
    const left=Math.min(...boxes.map(b=>b.x)),top=Math.min(...boxes.map(b=>b.y));
    const right=Math.max(...boxes.map(b=>b.x+b.w)),bottom=Math.max(...boxes.map(b=>b.y+b.h));
    if(![left,top,right,bottom].every(Number.isFinite)||right-left>1000||bottom-top>600)return page;
    const dx=left<0?-left:right>1000?1000-right:0;
    const dy=top<0?-top:bottom>600?600-bottom:0;
    if(!dx&&!dy)return page;
    repaired=true;
    return {...page,elements:page.elements.map(el=>translate(el,dx,dy))};
  });
  const final=generatedPagesSchema.safeParse(pages);
  if(!final.success)throw new ChalkResponseError("Drawing layout could not be safely repaired");
  const issues=chalkQualityIssues(final.data,narration);
  if(issues.length)throw new ChalkResponseError(issues.join("; "));
  return {pages:final.data,repaired};
}
