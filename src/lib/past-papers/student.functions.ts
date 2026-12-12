import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {z} from "zod";
import {parsePastPaperImport} from "./import-schema";
import type {SupabaseClient} from "@supabase/supabase-js";
export const listPublishedPastPapers=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).handler(async ({context})=>{
 const access=await context.supabase.rpc("my_access");
 if(access.error || (access.data as {status?:string}|null)?.status!=="active") throw new Error("Active account required.");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 const db=supabaseAdmin as unknown as SupabaseClient;
 const r=await db.from("past_paper_drafts").select("id,exam_year,region,paper_code,paper_type").eq("grade",12).not("published_at","is",null).order("exam_year",{ascending:false}).limit(100);
 if(r.error) throw new Error("Question bank unavailable.");
 return z.array(z.object({id:z.string(),exam_year:z.number(),region:z.string(),paper_code:z.string(),paper_type:z.string()})).parse(r.data);
});
export const openPublishedPastPaper=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.string().uuid().parse).handler(async ({data,context})=>{
 const access=await context.supabase.rpc("my_access");
 if(access.error || (access.data as {status?:string}|null)?.status!=="active") throw new Error("Active account required.");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 const db=supabaseAdmin as unknown as SupabaseClient;
 const r=await db.from("past_paper_drafts").select("payload,revision").eq("grade",12).eq("id",data).not("published_at","is",null).single();
 if(r.error||!r.data) throw new Error("Paper unavailable.");
 const {studentPaper}=await import("./publication");
 const paper=parsePastPaperImport(JSON.stringify(r.data.payload));
 return {...studentPaper(paper),revision:Number(r.data.revision),practiceKeys:paper.sections.flatMap(s=>s.questions.filter(q=>!q.aiAnswerPending).map(q=>({sectionKey:s.key,number:q.number,acceptedAnswers:q.acceptedAnswers,explanation:q.explanation??null,markingCriteria:q.markingCriteria??null})))};
});

export const checkPastPaperPracticeAnswer=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid(),revision:z.number().int().positive(),sectionKey:z.string().min(1).max(500),number:z.string().min(1).max(500),answer:z.string().trim().min(1).max(20000)}).parse).handler(async({data,context})=>{
 const access=await context.supabase.rpc("my_access");
 if(access.error||(access.data as {status?:string}|null)?.status!=="active")throw Error("Active account required.");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 const db=supabaseAdmin as unknown as SupabaseClient;
 const r=await db.from("past_paper_drafts").select("payload").eq("grade",12).eq("id",data.id).eq("revision",data.revision).not("published_at","is",null).single();
 if(r.error||!r.data)throw Error("Paper changed or is unavailable. Reopen the paper.");
 const paper=parsePastPaperImport(JSON.stringify(r.data.payload));
 const section=paper.sections.find(s=>s.key===data.sectionKey);
 const question=section?.questions.find(q=>q.number===data.number);
 if(!section||!question||question.aiAnswerPending)throw Error("Reviewed question unavailable.");
 const {gradePracticeAnswer}=await import("./practice");
 return gradePracticeAnswer(question,data.answer,section.instructions,section.key);
});
