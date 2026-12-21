// Compile provider-authored teaching beats to the original native Chalk schema.
// No narration, diagram content, or geometry is generated locally.
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
export function compileBeats(value:unknown):unknown|null{
 if(!record(value)||!Array.isArray(value.segments)||!value.segments.some(s=>record(s)&&"beats" in s))return null;
 if(value.segments.length<1||value.segments.length>6)throw Error("Invalid segment count");
 const segments=value.segments.map(s=>{
  if(!record(s)||!Array.isArray(s.beats)||s.beats.length<1||s.beats.length>5||"narration" in s||"elements" in s)throw Error("Invalid beats");
  const beats=s.beats.map(b=>{
   if(!record(b)||typeof b.speech!=="string"||!b.speech.trim()||!Array.isArray(b.elements)||b.elements.length>5||!b.elements.every(record))throw Error("Invalid beat");
   return {speech:b.speech.trim(),elements:b.elements};
  });
  const narration=beats.map(b=>b.speech).join(" ");
  if(narration.length>360)throw Error("Too much narration");
  // Whole spoken beat is an exact cue. Reject an ambiguous repeated beat,
  // including a shorter phrase already spoken inside a preceding beat.
  let cursor=0;
  const elements=beats.flatMap(b=>{
   const n=narration.normalize("NFC"),cue=b.speech.normalize("NFC");
   if(b.elements.length&&n.indexOf(cue)!==cursor)throw Error("Ambiguous beat");
   cursor+=cue.length+1;
   return b.elements.map(e=>({...e,cue}));
  });
  const {beats:_beats,...meta}=s;
  return {...meta,narration,elements};
 });
 return {...value,segments};
}
