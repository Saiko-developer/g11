import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireUser } from "@/lib/api-guard.server";
import { withAiCredit } from "@/lib/ai-credit.server";
import { studioGenerate, studioGenerationUnavailable } from "@/lib/academy-studio-ai.server";
import { curriculumSection, teachingUnits } from "@/lib/classroom/curriculum-catalog";
import { studyDate } from "./study-scheduler.server";

const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const gradeSchema=z.union([z.literal(10),z.literal(11),z.literal(12)]);
const planSchema=z.object({tasks:z.array(z.object({
  topic:z.string().min(1).max(180),minutes:z.number().int().min(1).max(60),
  activity:z.string().min(1).max(700),
}).strict()).min(1).max(8)}).strict();

export async function aiStudyPlan(request:Request){
  const url=new URL(request.url);
  if(!["GET","POST"].includes(request.method))return json({error:"Method unavailable"},405);
  if(request.method==="POST" && request.headers.get("origin")!==url.origin)return json({error:"Forbidden"},403);
  const auth=await requireUser(request,{enforceAccountStatus:true,reportServiceErrors:true});
  if(auth instanceof Response)return auth;
  const grade=gradeSchema.safeParse(Number(url.searchParams.get("grade")));
  if(!grade.success)return json({error:"Select Grade 10, 11 or 12"},400);
  const selectedGrade=grade.data;
  const date=studyDate();
  const db=supabaseAdmin as unknown as SupabaseClient;
  const history=()=>db.from("academy_ai_study_plans").select("plan").eq("user_id",auth.userId)
    .eq("grade",selectedGrade).eq("study_date",date).maybeSingle();
  const existing=await history();
  if(existing.error)return json({error:"Saved study plans are temporarily unavailable"},503);
  if(existing.data || request.method==="GET")return json({plan:existing.data?.plan??null});
  return withAiCredit(request,"generate",async()=>{
    try{
      const progress=await db.from("classroom_progress").select("lesson_id,completed").eq("user_id",auth.userId).limit(500);
      if(progress.error)return json({error:"Study progress temporarily unavailable"},503);
      const completedUnits=new Set<number>();
      const startedUnits=new Set<number>();
      for(const row of progress.data??[]){
        const id=String(row.lesson_id).match(/^g(10|11|12)-u(1[0-2]|[1-9])(?:-|$)/);
        if(!id || Number(id[1])!==selectedGrade)continue;
        (row.completed?completedUnits:startedUnits).add(Number(id[2]));
      }
      let minutes=30;
      const weakTopics=new Map<string,number>();
      const topics=teachingUnits(selectedGrade).flatMap(unit=>{
        const topic=curriculumSection(selectedGrade,unit.number,"grammar")?.topic;
        return topic?[{unit:unit.number,topic}]:[];
      });
      if(selectedGrade===12){
        const [settings,mistakes]=await Promise.all([
          db.from("grade12_study_settings").select("minutes").eq("user_id",auth.userId).maybeSingle(),
          db.from("grade12_mistakes").select("entry").eq("user_id",auth.userId).limit(100),
        ]);
        if(settings.error || mistakes.error)return json({error:"Study settings temporarily unavailable"},503);
        if(settings.data?.minutes===15 || settings.data?.minutes===60)minutes=settings.data.minutes;
        for(const row of mistakes.data??[]){
          const topic=row.entry?.question?.topic;
          if(row.entry?.mastered!==true && topics.some(item=>item.topic===topic))
            weakTopics.set(topic,(weakTopics.get(topic)??0)+1);
        }
      }
      // Only approved curriculum labels and aggregate progress leave Academy.
      const result=await studioGenerate<unknown>("study.plan",selectedGrade,{
        system:`You are Saya Owl, a Myanmar Grade ${selectedGrade} English study coach. Return JSON {tasks:[{topic,minutes,activity}]}. Use only supplied topic labels. Write concise, actionable Burmese activities. Sum exactly to ${minutes} minutes; include one to eight tasks.`,
        prompt:JSON.stringify({topics,unitsWithCompletedClassroomActivity:[...completedUnits],
          unitsWithInProgressActivity:[...startedUnits],weakTopics:[...weakTopics]}),
        maxOutputTokens:1800,
      },request.signal);
      const plan=planSchema.safeParse(result);
      if(!plan.success || plan.data.tasks.reduce((total,task)=>total+task.minutes,0)!==minutes ||
         plan.data.tasks.some(task=>!topics.some(item=>item.topic===task.topic)))return studioGenerationUnavailable();
      const {error}=await db.from("academy_ai_study_plans").upsert({
        user_id:auth.userId,grade:selectedGrade,study_date:date,plan:{...plan.data,date,minutes},
      },{onConflict:"user_id,grade,study_date",ignoreDuplicates:true});
      if(error)return json({error:"Study plan could not be saved"},503);
      const saved=await history();
      return saved.data ? json({plan:saved.data.plan}) : json({error:"Study plan could not be reopened"},503);
    }catch{return studioGenerationUnavailable();}
  },true);
}
