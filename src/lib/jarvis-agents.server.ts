import { audioCatalog,supplementalClip } from "./permanent-audio/catalog.server";
import { rows } from "./permanent-audio/store.server";
import type { AudioCatalogRow,AudioVersion } from "./permanent-audio/types";
import { inspectJarvisUnit } from "./jarvis-intelligence.server";
import { grade12BoardSection } from "./classroom/grade12-board.server";
import { z } from "zod";

export const agentScope=z.object({grade:z.union([z.literal(10),z.literal(11),z.literal(12)]),unit:z.number().int().min(1).max(12),skill:z.enum(["reading","grammar","writing","vocabulary","listening","speaking"])});
export type AgentScope=z.infer<typeof agentScope>;
export async function audioCandidates(scope:AgentScope,limit=5){
 const [manifest,catalog,versions]=await Promise.all([audioCatalog(),rows<AudioCatalogRow>("lesson_mp3_catalog"),rows<AudioVersion>("lesson_mp3_versions")]);
 const known=new Map([...manifest,...catalog.flatMap(supplementalClip)].map(c=>[c.id,c]));
 const active=new Set(versions.filter(v=>["queued","generating","pending","approved"].includes(v.status)).map(v=>v.clip_id));
 const candidates=catalog.filter(c=>c.grade===scope.grade&&c.unit===scope.unit&&c.section===scope.skill&&!c.removed_from_lesson&&!c.approved_version&&!c.script_draft&&!active.has(c.id)&&known.get(c.id)?.script_hash===c.script_hash)
 .sort((a,b)=>a.lesson_id.localeCompare(b.lesson_id)||a.segment_order-b.segment_order||a.id.localeCompare(b.id));
 return {eligible:candidates.length,clips:candidates.slice(0,limit).map(c=>({id:c.id,hash:c.script_hash,lesson:c.lesson_id,order:c.segment_order})),note:"Registered missing audio only. Existing versions, script drafts and unregistered clips are excluded. Teacher Setup preparation is checked before enqueue."};
}
export async function planUnit(scope:AgentScope){
 const inspected=await inspectJarvisUnit(scope.grade,scope.unit);
 const section=inspected.sections.find(s=>s.skill===scope.skill);
 const audio=await audioCandidates(scope);
 const steps:{agent:string;action:string;count:number|null}[]=[];
 if(section?.audio?.scriptDrafts)steps.push({agent:"Content",action:"Review saved script drafts in Teacher Setup before generating audio",count:section.audio.scriptDrafts});
 if(audio.eligible)steps.push({agent:"Audio",action:"Propose missing registered audio for VoxCPM2 Cloud",count:audio.eligible});
 if(scope.grade===12){
  const entries=await grade12BoardSection(scope.unit,scope.skill,true,scope.unit===1&&scope.skill==="reading");
  const missing=entries.filter(e=>e.registered&&!e.support&&!e.generatedDraft&&!e.preparedDraft).length;
  const drafts=entries.filter(e=>!e.support&&(e.generatedDraft||e.preparedDraft)).length;
  if(missing)steps.push({agent:"Content",action:"Propose missing whiteboard drafts",count:missing});
  if(drafts)steps.push({agent:"Content",action:"Review existing whiteboard drafts",count:drafts});
 }
 if(section?.audio?.pendingAudio)steps.push({agent:"Audio",action:"Review generated MP3s before approval",count:section.audio.pendingAudio});
 return {scope,steps,inspection:section??null,checkedAt:inspected.checkedAt,limitation:"Plan only. No actions executed. Unknown or unregistered content requires manual review; no conclusion of full curriculum completion."};
}

/** Read-only Studio handoff. JARVIS can plan a batch but only a teacher may
 * review and publish a Director revision. The Studio API owns draft editing. */
export async function inspectStudioScope(skill:"reading"|"grammar"|"writing"){
 const entries=await grade12BoardSection(1,skill,false,skill==="reading");
 const approved=entries.filter(e=>e.audioApproved&&e.version);
 return {grade:12,unit:1,skill,approvedRecordings:approved.length,existingDirectorRevisions:approved.filter(e=>e.directorApproved).length,clips:approved.map(e=>({id:e.id,order:e.order,hasDirector:!!e.directorApproved})),handoff:"Teacher Setup → Grade 12 → Unit 1 → Intelligent Lesson Director → Bulk AI draft editing. No draft or approval was created."};
}
