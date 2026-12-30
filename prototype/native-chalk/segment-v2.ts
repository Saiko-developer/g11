// Textbook-specific lesson planning and deterministic layout. The provider
// authors all speech and board content; the compiler supplies geometry and IDs.
import { ClipResponseError, parseJsonEnvelope } from "./generation";
import type { Lesson } from "./catalog";
import type { Clip, Segment, BoardElement } from "./schema";
import { validate } from "./contract";
import { reviewTeaching } from "./pedagogy";

export const V2_FORMAT = `Return ONE complete JSON object, no markdown or commentary.
{"beats":[{"say":"Natural spoken Burmese and English","show":"Short meaningful board text","mark":"underline"},{"say":"Further explanation","show":"Another meaningful board line","arrow":true}]}
Generate only the requested teaching step. 1–4 beats, each say is required and natural spoken text. show is optional (one string, max 160 characters); mark is optional underline or box, only when show exists; arrow is optional true linking the preceding shown row to this row. No coordinates, IDs, cues, title, reply, boardPlan, or nested drawings. Include at least one genuinely useful board line. Preserve exact English examples and teach their Burmese meaning and reasoning. Use no repeated identical spoken beats. Total say across all beats at most 360 characters, including spaces. Use at least 115 Burmese characters for a full-lesson step. Do not add filler merely to meet length. Close every object and array.`;

export type Stage={title:string;instruction:string;examples?:string[]};
const cleanExample=(s:string)=>s.replace(/^(?:[AB]:|[ab]\))\s*/,"").replace(/\s*\([^)]*\)\s*$/,"").trim();
export function lessonStages(lesson:Lesson):Stage[]{
 if(!lesson.exercise){
  const source=JSON.parse(lesson.source) as {examples:{en:string;meaning:string}[];negative:string};
  const examples=source.examples.flatMap(({en,meaning})=>{
   const lines=en.split("\n").map(cleanExample).filter(Boolean);
   // Keep the two-person dialogue together, but independently teach separately
   // labelled obligation and advisability examples.
   const groups=/^a\)/i.test(en)?lines.map(l=>[l]):[lines];
   return groups.map((group,i)=>({title:lesson.title+" · "+(groups.length>1?(i===0?"Obligation":"Advisability"):meaning.replace(/\.$/,"")),instruction:"Read and display these exact textbook example line(s), give natural Burmese meaning and explain why this use and verb form fit. Focus on "+meaning,examples:group}));
  });
  return [
   {title:lesson.title+" · Structure",instruction:"Introduce the selected modal's meaning and reusable subject + modal + base verb structure. Explain why the main verb stays in base form; do not repeat the upcoming textbook examples."},
   ...examples,
   {title:lesson.title+" · Negative and practice",instruction:"Teach the supplied negative form "+source.negative+" and how it differs from the positive form. Give a short independent practice/check without solving it."},
  ];
 }
 if(lesson.section==="Writing")return [
  {title:"Understand the task",instruction:"Read the actual task, identify audience, purpose and required format in Burmese. Show the task's key wording, not an answer."},
  {title:"Brainstorm",instruction:"Guide the student's own brainstorming through questions and categories. Leave all assigned topic-specific answers empty."},
  {title:"Organize and build sentences",instruction:"Teach the requested format and model sentence-building/linking on a substantially different topic. Never draft any part of the assigned answer."},
  {title:"Independent writing and review",instruction:"Guide revision, checking structure, grammar and completeness, then invite independent writing. Do not supply ideas or the answer."},
 ];
 return [
  {title:"Understand the exercise",instruction:"Read the selected original exercise instruction and question; show the exact incomplete question with its blank on the board, but say the word blank rather than speaking underscore characters. Explain the task naturally in Burmese. Do not fill any blank."},
  {title:"Choose by meaning",instruction:"Explain the modal meanings and how context helps decide, without narrowing the assigned exercise to one option."},
  {title:"Practice the method",instruction:"Teach the decision process with a genuinely different example unrelated to the assigned blank; explain why and the base verb structure. Do not solve the selected exercise."},
  {title:"Independent check",instruction:"Guide checking the student's own sentence or choice, including base verb and intended meaning. Invite independent practice without giving solutions."},
 ];
}
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const fail=(detail:string):never=>{throw new ClipResponseError("InvalidNativeClip",detail)};
const english=(s:string)=>s.normalize("NFC").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const burmese=(s:string)=>s.match(/[\u1000-\u109f]/gu)?.length??0;
type Beat={say:string;show?:string;mark?:"underline"|"box";arrow?:boolean};
function normalizeBeat(input:unknown):{beat:Beat;repaired:boolean}{
 if(!record(input))return fail("Beat must be an object");
 // Known aliases only. Conflicting values and unsupported objects fail closed.
 const one=(primary:string,alias:string)=>{
  if(input[primary]!==undefined&&input[alias]!==undefined&&input[primary]!==input[alias])return fail("Conflicting beat fields");
  return input[primary]??input[alias];
 };
 const say=one("say","speech"),rawShow=one("show","board");
 const show=rawShow===null||rawShow===""?undefined:rawShow;
 const mark=input.mark===null?undefined:input.mark,arrow=input.arrow===null?undefined:input.arrow;
 if(typeof say!=="string"||!say.trim())return fail("Missing spoken beat");
 if(show!==undefined&&(typeof show!=="string"||!show.trim()||show.length>160))return fail("Invalid board text");
 if(mark!==undefined&&mark!=="underline"&&mark!=="box")return fail("Invalid emphasis");
 if(arrow!==undefined&&typeof arrow!=="boolean")return fail("Invalid arrow");
 if((mark!==undefined||arrow===true)&&show===undefined)return fail("Visual action requires board text");
 // Ignore only well-understood non-content metadata; never drop unsupported drawings.
 if(Object.keys(input).some(k=>!["say","speech","show","board","mark","arrow"].includes(k)))return fail("Unsupported beat field");
 return {beat:{say:say.trim().normalize("NFC"),...(typeof show==="string"?{show:show.trim().normalize("NFC")}:{}),...(mark?{mark:mark as Beat["mark"]}:{}),...(arrow===true?{arrow:true}:{})},repaired:say!==input.say||show!==input.show||mark!==input.mark||arrow!==input.arrow};
}
function wrap(text:string):string{
 const lines:string[]=[];
 for(const paragraph of text.split(/\r?\n/)){
  let line="";
  // Grapheme-aware word wrapping without discarding content.
  const tokens=Array.from(new Intl.Segmenter("my",{granularity:"word"}).segment(paragraph),v=>v.segment);
  for(const t of tokens){
   if(line&&[...line+t].length>65){lines.push(line.trim());line=""}
   if([...t].length>65){
    for(const {segment:g} of new Intl.Segmenter("my",{granularity:"grapheme"}).segment(t)){
     if(line&&[...line+g].length>65){lines.push(line.trim());line=""}
     line+=g;
    }
   }else line+=t;
  }
  if(line.trim())lines.push(line.trim());
 }
 if(lines.length<1||lines.length>4)return fail("Board text exceeds safe layout");
 return lines.join("\n");
}
/** Compile one stage. Cues are actual speech, and generated IDs are unique per stage. */
export function parseV2Segment(raw:string,stage:Stage,index:number,minBurmese=115):{segment:Segment;repaired:boolean}{
 let {value,repaired}=parseJsonEnvelope(raw);
 if(record(value)&&record(value.segment)&&Object.keys(value).length===1){value=value.segment;repaired=true}
 if(!record(value)||!Array.isArray(value.beats)||value.beats.length<1||value.beats.length>4||Object.keys(value).some(k=>k!=="beats"))return fail("Expected one object with 1–4 beats");
 const beats=value.beats.map(b=>{const result=normalizeBeat(b);repaired||=result.repaired;return result.beat});
 const narration=beats.map(b=>b.say).join(" ");
 if(narration.length>360||burmese(narration)<minBurmese)throw new ClipResponseError("IncompleteTeaching","Step needs substantive Burmese explanation within 360 characters");
 const elements:BoardElement[]=[];let offset=0,row=0;
 let decorations=8-beats.filter(b=>b.show).length;
 for(const beat of beats){
  if(beat.show){
   // A repeated spoken phrase can sometimes be safely disambiguated by
   // extending its exact cue into following speech, without moving its
   // starting position. Otherwise reject rather than schedule it earlier.
   let cue=beat.say;
   if(narration.indexOf(cue)!==offset){
    const contextual=narration.slice(offset);
    if(narration.indexOf(contextual)!==offset)return fail("Repeated or ambiguous spoken drawing cue");
    cue=contextual;repaired=true;
   }
   const id="s"+index+"-row"+row,y=70+row*120;
   if(beat.arrow&&row>0&&decorations>0){decorations--;elements.push({type:"arrow",id:id+"-arrow",cue,x1:50,y1:y-62,x2:50,y2:y-13,color:"orange"});}
   else if(beat.arrow)repaired=true; // No previous row; harmless optional decoration.
   elements.push({type:"text",id,cue,x:85,y,text:wrap(beat.show),size:"sm",color:row===0?"ink":"blue"});
   if(beat.mark&&decorations>0){decorations--;elements.push({type:"highlight",id:id+"-mark",cue,target:id,style:beat.mark,color:"green"});}else if(beat.mark)repaired=true;
   row++;
  }
  offset+=beat.say.length+1;
 }
 if(!row||elements.length>8)return fail("Expected 1–4 useful board rows and at most eight native actions");
 // The exact assigned example must be spoken, not just mentioned on the board.
 const board=english(elements.map(e=>e.type==="text"?e.text:"").join(" "));
 if(stage.examples?.some(en=>!english(narration).includes(english(en))||!board.includes(english(en))))throw new ClipResponseError("IncompleteTeaching","Missing exact assigned textbook example in speech or board");
 const segment:Segment={newBoard:true,boardTitle:stage.title,boardPlan:"Teacher-authored rows with progressive emphasis; deterministic spaced layout.",narration,elements};
 // A concept-sized step is a board; speech-only beats never create new pages.
 try{validate({title:stage.title,reply:"Ready",segments:[segment]})}catch{return fail("Compiled drawing rejected native validation")}
 return {segment,repaired};
}
export function checkV2Segment(segment:Segment,stage:Stage,index:number){
 validate({title:stage.title,reply:"Ready",segments:[segment]});
 if(segment.boardTitle!==stage.title||!segment.newBoard||burmese(segment.narration)<115||segment.elements.some(e=>!e.id.startsWith("s"+index+"-row"))||stage.examples?.some(en=>!english(segment.narration).includes(english(en))||!english(segment.elements.map(e=>e.type==="text"?e.text:"").join(" ")).includes(english(en))))throw Error("Invalid saved V2 segment");
}
export function assembleV2(lesson:Lesson,segments:Segment[]):Clip{
 if(segments.length!==lessonStages(lesson).length)throw Error("Incomplete V2 lesson");
 const clip=validate({title:lesson.title,reply:"Ready",segments});
 reviewTeaching(lesson,clip);
 return clip;
}
