import type {SupabaseClient} from "@supabase/supabase-js";
import {makePlan,type ReviewEntry} from "./revision-plan";
import {examPhase} from "./study-automation";
import {textbookTopicItems} from "./topic-bank";
import {poemPool} from "./poem-practice";
export async function runStudyJobs(db:SupabaseClient,now=new Date()){
 const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Yangon",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
 let processed=0,failed=0,offset=0;const bank=textbookTopicItems(),poetry=poemPool(-1);
 // Bounded scan; each job is idempotent and existing plans are never overwritten.
 while(offset<1000){const {data:settings,error}=await db.from("grade12_study_settings").select("user_id,minutes,exam_date").eq("enabled",true).order("user_id").range(offset,offset+49);if(error)throw error;if(!settings?.length)break;
 const {data:existing,error:existingError}=await db.from("grade12_study_jobs").select("user_id").eq("study_date",date).in("user_id",settings.map(s=>s.user_id));if(existingError)throw existingError;const done=new Set((existing??[]).map(s=>s.user_id));
 for(const s of settings){if(done.has(s.user_id))continue;if(processed+failed>=20)return {processed,failed,date};try{const {data:rows,error:e}=await db.from("grade12_mistakes").select("entry").eq("user_id",s.user_id).order("updated_at",{ascending:false}).limit(500);if(e)throw e;const entries=(rows??[]).map(r=>r.entry as ReviewEntry).filter(e=>e?.question?.id&&typeof e.question.answer==="string"&&typeof e.updatedAt==="number");const minutes=s.minutes===15||s.minutes===60?s.minutes:30;const plan=makePlan(date,minutes,entries,bank,poetry,now.getTime(),examPhase(date,s.exam_date??""));const {error:write}=await db.from("grade12_study_jobs").upsert({user_id:s.user_id,study_date:date,plan},{onConflict:"user_id,study_date",ignoreDuplicates:true});if(write)throw write;processed++;}catch{failed++;}}
 offset+=settings.length;if(settings.length<50)break;
 }return {processed,failed,date};
}
