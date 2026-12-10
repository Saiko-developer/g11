import {requireUser} from "@/lib/api-guard.server";
import {supabaseAdmin} from "@/integrations/supabase/client.server";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ensureStudyPlan,studyDate} from "./study-scheduler.server";
import type {RevisionDay} from "./revision-plan";
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
export async function studyPlanRequest(request:Request){
 if(request.method!=="POST"||request.headers.get("origin")!==new URL(request.url).origin)return json({error:"Forbidden"},403);
 const auth=await requireUser(request,{enforceAccountStatus:true,reportServiceErrors:true});if(auth instanceof Response)return auth;
 const db=supabaseAdmin as unknown as SupabaseClient;const today=studyDate();
 // Existing local plans can be uploaded only by their authenticated owner. Never replace a cloud plan.
 try{const raw=await request.text();if(raw.length>1048576)return json({error:"PLAN_TOO_LARGE"},413);const body=JSON.parse(raw||"{}") as {plan?:RevisionDay};const plan=body.plan;
 if(plan&&plan.date===today&&[15,30,60].includes(plan.minutes)&&Array.isArray(plan.tasks)&&plan.tasks.length<=8&&plan.tasks.every(t=>typeof t.id==="string"&&typeof t.title==="string"&&typeof t.minutes==="number"&&Array.isArray(t.items)&&t.items.length<=24&&t.items.every(q=>typeof q.id==="string"&&typeof q.answer==="string"))&&plan.tasks.reduce((n,t)=>n+t.items.length,0)<=24&&plan.checked&&typeof plan.checked==="object"){
 const {error}=await db.from("grade12_study_jobs").upsert({user_id:auth.userId,study_date:today,plan},{onConflict:"user_id,study_date",ignoreDuplicates:true});if(error)throw Error("PLAN_WRITE");
 }
 return json({plan:await ensureStudyPlan(db,auth.userId)});
 }catch(e){return json({error:e instanceof Error&&/^[A-Z_]{1,32}$/.test(e.message)?e.message:"PLAN_UNAVAILABLE"},503);}
}
