import {cueFraction} from "./timeline";
type RecordValue=Record<string,unknown>;
const record=(value:unknown):value is RecordValue=>!!value&&typeof value==="object"&&!Array.isArray(value);
const asString=(value:unknown)=>typeof value==="string"&&value.trim()?value.trim():null;
const annotation=new Set(["line","arrow","brace","curve","highlight"]);
/** Match only words actually spoken, not fuzzy guesses. Case and line breaks
 * may differ between board text and spoken narration. Return the actual text. */
function exactSpoken(narration:string,value:unknown):string|null{
 const phrase=asString(value);if(!phrase)return null;
 const n=narration.normalize("NFC"),p=phrase.normalize("NFC");
 if(cueFraction(n,p)!==null)return p;
 const words=p.split(/\s+/).map(w=>w.replace(/[.*+?^$${}()|[\]\\]/g,"\\$&"));
 if(words.join("").length<2)return null;
 const matches=[...n.matchAll(new RegExp(words.join("\\s+"),"giu"))];
 return matches.length===1?matches[0][0]:null;
}
export type VisualRepairs={ids:number;cues:number;attachedCues:number;aliases:number;reordered:number};
/** Recover metadata, not teaching content. Narration, text, positions, and
 * segment boundaries are immutable. Final strict validation remains required. */
export function repairNativeMetadata(value:unknown):{value:unknown;repairs:VisualRepairs}{
 const repairs:VisualRepairs={ids:0,cues:0,attachedCues:0,aliases:0,reordered:0};
 if(!record(value)||!Array.isArray(value.segments))return {value,repairs};
 const copy=structuredClone(value);
 const segments=copy.segments as unknown[];
 const allIds=new Set<string>();
 const reserved=new Set<string>();
 for(const raw of segments)if(record(raw)&&Array.isArray(raw.elements))for(const e of raw.elements)if(record(e)&&asString(e.id))reserved.add(asString(e.id)!);
 // Original ids can refer to an earlier element on the current board only.
 let board=new Map<string,{id:string;segment:number;element:RecordValue}[]>();
 for(let i=0;i<segments.length;i++){
  const s=segments[i];if(!record(s)||typeof s.narration!=="string"||!Array.isArray(s.elements))continue;
  if(s.newBoard)board=new Map();
  const elements=s.elements as unknown[];
  let previousCue:string|null=null;
  for(let j=0;j<elements.length;j++){
   const e=elements[j];if(!record(e))continue;
   const original=asString(e.id)??(typeof e.id==="number"&&Number.isFinite(e.id)?String(e.id):null);
   let id=original;
   if(!id||allIds.has(id)){
    id="chalk-s"+(i+1)+"-e"+(j+1);
    while(reserved.has(id)||allIds.has(id))id+="-x";
   }
   if(e.id!==id){e.id=id;repairs.ids++}
   allIds.add(id);
   const targetRef=asString(e.target)??(typeof e.target==="number"?String(e.target):null);
   const targets=targetRef?board.get(targetRef):undefined;
   const target=targets?.length===1?targets[0]:undefined;
   if((e.type==="underline"||e.type==="circle"||e.type==="box")&&target){
    e.style=e.type;e.type="highlight";repairs.aliases++;
   }
   if(e.type==="highlight"&&target&&e.target!==target.id){e.target=target.id;repairs.ids++}
   // An ambiguous duplicate target must not be silently attached to the wrong item.
   if(e.type==="highlight"&&targets&&targets.length>1)delete e.target;
   const supplied=asString(e.cue);
   let cue=exactSpoken(s.narration,supplied);
   if(!cue){
    cue=exactSpoken(s.narration,e.type==="text"?e.text:e.label);
    if(!cue&&target&&e.type==="highlight"){
     cue=exactSpoken(s.narration,target.element.text??target.element.label)||
      (target.segment===i?exactSpoken(s.narration,target.element.cue):null);
     if(cue)repairs.attachedCues++;
    }
    // Unlabelled strokes/annotations can accompany the immediately preceding
    // anchored item. No invented phrase, and never apply this to text/boxes.
    if(!cue&&!supplied&&previousCue&&annotation.has(String(e.type))&&!asString(e.label)&&e.type!=="highlight"){
     cue=previousCue;repairs.attachedCues++;
    }
   }
   if(cue){if(e.cue!==cue){e.cue=cue;repairs.cues++}previousCue=cue}else previousCue=null;
   if(original){const entries=board.get(original)??[];entries.push({id,segment:i,element:e});board.set(original,entries)}
  }
  // Provider order can differ from narration order. Use only real cue positions.
  // An invalid dependency after sorting is still rejected by validate().
  if(elements.every(e=>record(e)&&typeof e.cue==="string"&&cueFraction(s.narration as string,e.cue)!==null)){
   const before=[...elements];
   elements.sort((a,b)=>(cueFraction(s.narration as string,(a as RecordValue).cue as string)??0)-(cueFraction(s.narration as string,(b as RecordValue).cue as string)??0));
   if(elements.some((e,j)=>e!==before[j]))repairs.reordered++;
  }
 }
 return {value:copy,repairs};
}
