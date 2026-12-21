import type {Lesson} from "./catalog";
import type {Clip} from "./schema";
import {ClipResponseError} from "./generation";

export function teachingDepth(lesson:Lesson,follow:boolean) {
 const common=`TEACHING QUALITY takes priority over decorative drawings. Speak like a real Myanmar English teacher: warm, formal neutral and conversational; no habitual greetings, filler or reading isolated labels. Give a natural Burmese meaning and explain why, not just what. Use an English example in context, progressive emphasis, then a short comprehension check. Keep speech natural and complete; 80–160 characters for the first useful spoken introduction, then fuller explanations. Silent visual beats are not required for every phrase: narration can continue on a board without drawings. Use a fresh uncluttered board only when moving to a different concept; no unnecessary pages. Keep arrows attached to meaningful labels or sentence parts. Never shrink the teaching to fix drawing complexity.`;
 if(follow)return common+" Answer the actual question directly, using the selected object and prior segment; explain the misunderstanding with a fresh relevant example. Keep exercise answers private. Do not repeat the entire lesson.";
 const method=lesson.section==="Writing"?
 `Read the actual task, identify audience/purpose and required format, explain the task in Burmese. Teach brainstorming as guiding questions, ordering and paragraph or table structure with empty slots. Demonstrate sentence-building or linking with a substantially different topic. Teach revision and self-check. Never fill the assigned table, write the student's reply, or supply topic-specific answers. For interview manners teach how to classify, for letter writing teach the reply structure and register.`:
 lesson.exercise?
 `Read the exact selected task without completing it. Explain how to interpret meaning and identify form, model the reasoning on a genuinely different example, then ask the student to apply the method independently. Show how to check base verb and sentence form. Do not narrow the assigned blank to one choice or reveal solutions.`:
 `Teach EVERY use and example in the selected textbook, not merely the first one. Begin with a useful meaning and the subject + modal + base verb structure. For each textbook use, read its exact English example, give the full natural Burmese meaning, explain the context and WHY this modal and verb form fit. Explain the difference between uses (e.g. physical ability versus acquired skill, permission versus possibility); show question/negative or passive structure where relevant to the selected source. Include the supplied negative form and a useful independent check. Use four to six segments; group related examples only if the explanation of each stays complete. Display example sentences with meaningful emphasis, not disconnected vocabulary labels.`;
 return common+"\n"+method+"\nFull lessons need 4–6 meaningful segments and at least 450 Burmese characters of explanation in total. Do not substitute a summary for a teaching lesson.";
}
const english=(s:string)=>s.normalize("NFC").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
export function reviewTeaching(lesson:Lesson,clip:Clip,follow=false){
 if(follow)return;
 const narration=clip.segments.map(s=>s.narration).join(" ");
 const burmese=narration.match(/[\u1000-\u109f]/gu)?.length??0;
 if(clip.segments.length<4||burmese<450)throw new ClipResponseError("IncompleteTeaching","Full lesson needs four or more segments and substantive Burmese explanation");
 if(!lesson.exercise){
  const source=JSON.parse(lesson.source) as {examples:{en:string}[]};
  const spoken=english(narration);
  const allBoard=english(clip.segments.flatMap(s=>s.elements.map(e=>e.type==="text"?e.text:"")).join(" "));
  for(const {en} of source.examples){
   // Dialogue labels and parenthesized usage tags are textbook metadata, not spoken example words.
   const lines=en.split("\n").map(line=>english(line.replace(/^(?:[AB]:|[ab]\))\s*/,"").replace(/\s*\([^)]*\)\s*$/,"")));
   if(lines.some(line=>line&&!spoken.includes(line)&&!allBoard.includes(line)))
    throw new ClipResponseError("IncompleteTeaching","Missing one or more actual textbook examples");
  }
 }
}
