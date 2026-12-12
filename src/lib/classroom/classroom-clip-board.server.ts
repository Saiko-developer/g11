import { createHash } from "node:crypto";
import { z } from "zod";
import { audioDb } from "../permanent-audio/store.server";
import { findAudioClip } from "../permanent-audio/catalog.server";
import { boardSupportSchema } from "./grade12-board";
import { resolveClassroomLesson } from "./unit-course";
import { stepAt } from "./types";
import grade10Notes from "@/data/classroom/grade10-unit1-board-notes.json";
import { pilotReply } from "./whiteboard-pilot-config.server";
import { bridgeBody } from "../academy-bridge.server";

const identity=z.object({
  clip:z.string().regex(/^[a-zA-Z0-9:_.-]{1,150}$/),
  narrationHash:z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
const selection=identity.pick({clip:true});
const action=identity.extend({action:z.enum(["inspect","generate","import","approve"]),confirmed:z.boolean().optional()}).strict();
const hash=(text:string)=>createHash("sha256").update(text).digest("hex");

// These are the fields the existing Reading, Grammar and Writing whiteboards consume.
const supportSchema=boardSupportSchema.pick({
  title:true,notes:true,focus:true,formulas:true,example:true,incorrect:true,check:true,parts:true,
}).strict();

async function currentClip(id:string) {
  const clip=await findAudioClip(id);
  if(!clip || clip.grade===12 || clip.source!=="classroom" || !["reading","grammar","writing","vocabulary","listening","speaking"].includes(clip.section))
    return null;
  const {data,error}=await audioDb().from("lesson_mp3_catalog")
    .select("script_hash,script_draft,removed_from_lesson").eq("id",id).maybeSingle();
  if(error)throw Error("Catalog unavailable");
  if(!data || data.removed_from_lesson || data.script_draft || data.script_hash!==clip.script_hash)return null;
  const lesson=resolveClassroomLesson(clip.grade,clip.lesson_id);
  if(!lesson)return null;
  const segment=stepAt(lesson,clip.segment_order-1).segment;
  if(clip.grade===10 && clip.unit===1 && clip.section==="reading" &&
    grade10Notes.some(note=>note.id===segment?.id))return null;
  return {...clip,narrationHash:hash(clip.text)};
}

async function readBoard(clip:string,narrationHash:string,state:"draft"|"approved"){
  const {data,error}=await audioDb().from("classroom_clip_boards").select("support")
    .eq("clip_id",clip).eq("narration_hash",narrationHash).eq("state",state).maybeSingle();
  if(error)throw Error("Board unavailable");
  return data ? supportSchema.parse(data.support) : null;
}

import { audioAdmin } from "../permanent-audio/admin.server";
import { bridgePost } from "../academy-bridge.server";
import { classroomAudioIdentity } from "./audio.server";
import { lessonClipCount, type ReadingLesson } from "./types";

export async function academyClipBoard(request:Request){
  if(request.method!=="POST")return pilotReply({error:"Method unavailable"},405);
  if(request.headers.get("origin")!==new URL(request.url).origin)return pilotReply({error:"Forbidden"},403);
  const admin=await audioAdmin(request);
  if(admin instanceof Response)return admin;
  const input=await bridgeBody(request,4096).catch(()=>null);
  const lookup=selection.safeParse(input);
  const update=action.safeParse(input);
  if(!lookup.success&&!update.success)return pilotReply({error:"Invalid board request"},400);
  try{
    const clip=await currentClip(lookup.success?lookup.data.clip:update.data!.clip);
    if(!clip)return pilotReply({error:"Current registered classroom narration unavailable"},409);
    const {narrationHash}=clip;
    const [draft,approved]=await Promise.all([readBoard(clip.id,narrationHash,"draft"),readBoard(clip.id,narrationHash,"approved")]);
    if(lookup.success)return pilotReply({narrationHash,draft,approved});
    if(!update.success || !update.data.confirmed || update.data.narrationHash!==narrationHash || approved)
      return pilotReply({error:"Board already approved or narration changed"},409);
    const operation=update.data.action;
    if(operation!=="import" && operation!=="approve")return pilotReply({error:"Unsupported board action"},400);
    let support=draft;
    if(operation==="import"){
      if(draft)return pilotReply({narrationHash,draft,approved});
      const payload={clip:clip.id,narrationHash};
      const remote=identity.extend({support:supportSchema}).strict().safeParse(
        await bridgePost("studio","/api/academy-bridge/approved-classroom-board",payload,12000,request.signal),
      );
      if(!remote.success || remote.data.clip!==clip.id || remote.data.narrationHash!==narrationHash)
        return pilotReply({error:"Matching approved Studio board unavailable"},503);
      support=remote.data.support;
    }
    if(!support || (await currentClip(clip.id))?.narrationHash!==narrationHash)
      return pilotReply({error:"Board draft missing or narration changed"},409);
    const state=operation==="approve"?"approved":"draft";
    const {error}=await audioDb().from("classroom_clip_boards").upsert({
      clip_id:clip.id,narration_hash:narrationHash,grade:clip.grade,lesson_id:clip.lesson_id,state,support,
      recorded_by:admin.userId,
    },{onConflict:"clip_id,narration_hash,state",ignoreDuplicates:true});
    if(error)throw Error("Board storage unavailable");
    return pilotReply({
      narrationHash,draft:await readBoard(clip.id,narrationHash,"draft"),
      approved:await readBoard(clip.id,narrationHash,"approved"),
    });
  }catch{return pilotReply({error:"Academy board unavailable"},503);}
}

export async function approvedClassroomClipBoards(lesson:ReadingLesson){
  const {data,error}=await audioDb().from("classroom_clip_boards").select("clip_id,narration_hash,support")
    .eq("grade",lesson.grade).eq("lesson_id",lesson.id).eq("state","approved").limit(500);
  if(error || !data?.length)return undefined;
  const rows=new Map(data.map(row=>[row.clip_id+":"+row.narration_hash,row.support]));
  return Promise.all(Array.from({length:lessonClipCount(lesson)},async(_,cursor)=>{
    const source=await classroomAudioIdentity(lesson,cursor);
    return supportSchema.safeParse(rows.get("classroom-"+source.hash+":"+hash(source.text))).data??null;
  }));
}
