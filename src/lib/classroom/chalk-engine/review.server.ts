import { z } from "zod";
import { audioDb } from "@/lib/permanent-audio/store.server";
import { classroomAdmin } from "../db.server";
import { grade12BoardSection } from "../grade12-board.server";
import { generatedPagesSchema, validateNarrationCues } from "./validated";
import { grade12SkillTopics } from "@/data/grade12/syllabus";
import { chalkQualityIssues } from "./director";
import { generateChalkPages, ChalkGenerationError, type ChalkAttempt } from "./generate.server";
import { chalkHash } from "./record.server";
const scope=z.object({unit:z.coerce.number().int().min(1).max(12),skill:z.enum(["reading","grammar","vocabulary","writing","listening","speaking"])});
const input=z.discriminatedUnion("action",[
  z.object({action:z.literal("generate"),clip:z.string().max(240),hash:z.string().regex(/^[a-f0-9]{64}$/)}),
  z.object({action:z.literal("approve"),clip:z.string().max(240),hash:z.string().regex(/^[a-f0-9]{64}$/),pages:generatedPagesSchema}),
]);
const fail=(error:string,status:number,attempts?:ChalkAttempt[])=>Response.json({error,...(attempts&&{attempts})},{status,headers:{"Cache-Control":"private, no-store"}});
export async function reviewChalk(request:Request,userId:string){
  if(!(await classroomAdmin(request)))return fail("Admin required",403);
  if(request.method!=="POST")return fail("Method not allowed",405);
  const selection=scope.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  const raw=await request.text();
  if(raw.length>45000)return fail("Drawing request too large",413);
  const body=input.safeParse(await new Response(raw).json().catch(()=>null));
  if(!selection.success||!body.success)return fail("Invalid drawing request",400);
  const {unit,skill}=selection.data;
  const {clip,hash}=body.data;
  const attempts:ChalkAttempt[]=[];
  try{
    const find=async()=>{
      let entries=await grade12BoardSection(unit,skill);
      if(unit===1&&skill==="reading"&&!entries.some(e=>e.id===clip))entries=await grade12BoardSection(unit,skill,false,true);
      const index=entries.findIndex(e=>e.id===clip&&e.narrationHash===hash&&e.audioApproved&&e.version);
      if(index<0)return null;
      return {entry:entries[index],context:{unit,topic:grade12SkillTopics[unit][skill],clipTitle:entries[index].title??grade12SkillTopics[unit][skill],clipNumber:index+1,clipCount:entries.length,previous:entries[index-1]?.audioApproved?entries[index-1].text.slice(-2200):undefined,next:entries[index+1]?.audioApproved?entries[index+1].text.slice(0,2200):undefined}};
    };
    const match=await find();
    if(!match)return fail("Approved narration changed or is unavailable",409);
    const {entry,context}=match;
    if(body.data.action==="generate"){
      const pages=await generateChalkPages(entry.text,skill,request.signal,context,attempt=>attempts.push(attempt));
      if(!await find())return fail("Approved narration changed during generation",409);
      return Response.json({pages,hash,attempts},{headers:{"Cache-Control":"private, no-store"}});
    }
    if(!validateNarrationCues(body.data.pages,entry.text))return fail("Drawing cues do not match the recording",400);
    const issues=chalkQualityIssues(body.data.pages,entry.text);
    if(issues.length)return fail(issues.join(". "),422);
    const {error}=await audioDb().from("grade12_classroom_board_support").upsert({clip_id:clip,narration_hash:chalkHash(clip,hash),unit,section:skill,support:{kind:"chalk-pages-v1",pages:body.data.pages},reviewed_by:userId,reviewed_at:new Date().toISOString()},{onConflict:"clip_id,narration_hash"});
    if(error)return fail("Unable to save drawing",503);
    return Response.json({approved:true,pages:body.data.pages},{headers:{"Cache-Control":"private, no-store"}});
  }catch(error){
    if(request.signal.aborted)return fail("Drawing request cancelled",408);
    if(error instanceof ChalkGenerationError)return fail(error.message,error.status,attempts);
    return fail("Drawing provider or storage unavailable",503);
  }
}
