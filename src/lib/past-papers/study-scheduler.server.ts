import type {SupabaseClient} from "@supabase/supabase-js";
import {makePlan,type ReviewEntry,type RevisionDay} from "./revision-plan";
import {examPhase} from "./study-automation";
import {textbookTopicItems} from "./topic-bank";
import {poemPool} from "./poem-practice";
export function studyDate(now=new Date()){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Yangon",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);return ["year","month","day"].map(k=>parts.find(p=>p.type===k)?.value).join("-");}
export async function ensureStudyPlan(db:SupabaseClient,uid:string,now=new Date()):Promise<RevisionDay>{
 const date=studyDate(now);
 const read=async()=>{const {data,error}=await db.from("grade12_study_jobs").select("plan").eq("user_id",uid).eq("study_date",date).maybeSingle();if(error)throw Error("PLAN_READ");return data?.plan as RevisionDay|undefined;};
 const existing=await read();if(existing)return existing;
 const {data:settings,error:settingsError}=await db.from("grade12_study_settings").select("minutes,exam_date").eq("user_id",uid).maybeSingle();if(settingsError)throw Error("SETTINGS_READ");
 const {data:rows,error}=await db.from("grade12_mistakes").select("entry").eq("user_id",uid).order("updated_at",{ascending:false}).limit(500);if(error)throw Error("NOTEBOOK_READ");
 const entries=(rows??[]).map(r=>r.entry as ReviewEntry).filter(e=>e?.question?.id&&typeof e.question.answer==="string"&&typeof e.updatedAt==="number");
 const minutes=settings?.minutes===15||settings?.minutes===60?settings.minutes:30;
 const plan=makePlan(date,minutes,entries,textbookTopicItems(),poemPool(-1),now.getTime(),examPhase(date,settings?.exam_date??""));
 if(!plan.tasks.length)throw Error("EMPTY_PLAN");
 const {error:write}=await db.from("grade12_study_jobs").upsert({user_id:uid,study_date:date,plan},{onConflict:"user_id,study_date",ignoreDuplicates:true});if(write)throw Error("PLAN_WRITE");
 const saved=await read();if(!saved)throw Error("PLAN_NOT_SAVED");return saved;
}
export async function runStudyJobs(db:SupabaseClient,now=new Date()){
 const date=studyDate(now);let processed=0,failed=0,offset=0,existingCount=0;const errors:Record<string,number>={};
 while(offset<1000){const {data:settings,error}=await db.from("grade12_study_settings").select("user_id").eq("enabled",true).order("user_id").range(offset,offset+49);if(error)throw Error("SETTINGS_SCAN");if(!settings?.length)break;
 const {data:existing,error:existingError}=await db.from("grade12_study_jobs").select("user_id").eq("study_date",date).in("user_id",settings.map(s=>s.user_id));if(existingError)throw Error("PLAN_SCAN");const done=new Set((existing??[]).map(s=>s.user_id));
 for(const s of settings){if(done.has(s.user_id)){existingCount++;continue;}if(processed+failed>=20)return {processed,failed,existing:existingCount,date,errors};try{await ensureStudyPlan(db,s.user_id,now);processed++;}catch(e){failed++;const code=e instanceof Error&&/^[A-Z_]{1,32}$/.test(e.message)?e.message:"UNKNOWN";errors[code]=(errors[code]??0)+1;}}
 offset+=settings.length;if(settings.length<50)break;
 }return {processed,failed,existing:existingCount,date,errors};
}
