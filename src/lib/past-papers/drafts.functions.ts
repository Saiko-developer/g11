import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { parsePastPaperImport } from "./import-schema";
import type { SupabaseClient } from "@supabase/supabase-js";

// New table is not yet present in generated integration types.
export const savePastPaperDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.string().max(2000000).parse)
  .handler(async ({ data, context }) => {
    const { assertActiveAdmin } = await import("../admin-account-service.server");
    await assertActiveAdmin(context.supabase);
    const paper = parsePastPaperImport(data);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as SupabaseClient;
    const result = await db.from("past_paper_drafts").insert({
      grade: paper.grade, exam_year: paper.year, region: paper.region,
      paper_code: paper.paperCode, paper_type: paper.paperType,
      payload: paper, created_by: context.userId,
    }).select("id").single();
    if (result.error?.code === "23505") throw new Error("A draft with this paper identity already exists. Existing draft was not changed.");
    if (result.error || !result.data) throw new Error("Could not save draft. Check database migration and try again.");
    return { id: String(result.data.id) };
  });

export const listPastPaperDrafts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertActiveAdmin } = await import("../admin-account-service.server");
    await assertActiveAdmin(context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as SupabaseClient;
    const result = await db.from("past_paper_drafts").select("id,exam_year,region,paper_code,created_at,revision,reviewed_at,published_at").eq("grade",12).order("created_at",{ascending:false}).limit(100);
    if(result.error) throw new Error("Could not load drafts. Check database migration.");
    return z.array(z.object({id:z.string(),exam_year:z.number(),region:z.string(),paper_code:z.string(),created_at:z.string(),revision:z.number().int(),reviewed_at:z.string().nullable(),published_at:z.string().nullable()})).parse(result.data);
  });
export const loadPastPaperDraft = createServerFn({ method:"POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.string().uuid().parse)
  .handler(async ({data,context})=>{
    const {assertActiveAdmin}=await import("../admin-account-service.server");
    await assertActiveAdmin(context.supabase);
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    const db=supabaseAdmin as unknown as SupabaseClient;
    const result=await db.from("past_paper_drafts").select("payload,revision,reviewed_at,published_at").eq("grade",12).eq("id",data).single();
    if(result.error || !result.data) throw new Error("Draft unavailable.");
    return {paper:parsePastPaperImport(JSON.stringify(result.data.payload)),revision:Number(result.data.revision),reviewedAt:result.data.reviewed_at as string|null,publishedAt:result.data.published_at as string|null};
  });

const versioned = z.object({id:z.string().uuid(),revision:z.number().int().positive()});
export const updatePastPaperDraft = createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator(versioned.extend({raw:z.string().max(2000000)}).parse)
 .handler(async ({data,context})=>{
  const {assertActiveAdmin}=await import("../admin-account-service.server");
  await assertActiveAdmin(context.supabase);
  const paper=parsePastPaperImport(data.raw);
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const db=supabaseAdmin as unknown as SupabaseClient;
  const result=await db.from("past_paper_drafts").update({exam_year:paper.year,region:paper.region,paper_code:paper.paperCode,paper_type:paper.paperType,payload:paper,revision:data.revision+1,reviewed_at:null,reviewed_by:null,published_at:null}).eq("grade",12).eq("id",data.id).eq("revision",data.revision).is("published_at",null).select("id").maybeSingle();
  if(result.error || !result.data) throw new Error("Update failed. Reload the draft; unpublish first if needed.");
  return {revision:data.revision+1};
 });
export const deletePastPaperDraft = createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator(versioned.parse)
 .handler(async ({data,context})=>{
  const {assertActiveAdmin}=await import("../admin-account-service.server");
  await assertActiveAdmin(context.supabase);
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const db=supabaseAdmin as unknown as SupabaseClient;
  const result=await db.from("past_paper_drafts").delete().eq("grade",12).eq("id",data.id).eq("revision",data.revision).is("published_at",null).select("id").maybeSingle();
  if(result.error || !result.data) throw new Error("Delete failed. Reload the draft; unpublish first if needed.");
  return {ok:true};
 });
export const reviewPublishPastPaper = createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator(versioned.extend({sourceVerified:z.literal(true),answersVerified:z.literal(true),rightsConfirmed:z.literal(true)}).parse)
 .handler(async ({data,context})=>{
  const {assertActiveAdmin}=await import("../admin-account-service.server");
  await assertActiveAdmin(context.supabase);
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const db=supabaseAdmin as unknown as SupabaseClient;
  const row=await db.from("past_paper_drafts").select("payload").eq("grade",12).eq("id",data.id).eq("revision",data.revision).is("published_at",null).single();
  if(row.error || !row.data) throw new Error("Draft changed. Reload before reviewing.");
  const paper=parsePastPaperImport(JSON.stringify(row.data.payload));
  const {assertPublishable}=await import("./publication");
  assertPublishable(paper);
  const now=new Date().toISOString();
  const result=await db.from("past_paper_drafts").update({reviewed_by:context.userId,reviewed_at:now,published_at:now,revision:data.revision+1}).eq("grade",12).eq("id",data.id).eq("revision",data.revision).is("published_at",null).select("id").maybeSingle();
  if(result.error || !result.data) throw new Error("Publishing failed. Reload the draft.");
  return {revision:data.revision+1,publishedAt:now};
 });
export const unpublishPastPaper = createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator(versioned.parse)
 .handler(async ({data,context})=>{
  const {assertActiveAdmin}=await import("../admin-account-service.server");
  await assertActiveAdmin(context.supabase);
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const db=supabaseAdmin as unknown as SupabaseClient;
  const result=await db.from("past_paper_drafts").update({published_at:null,reviewed_at:null,reviewed_by:null,revision:data.revision+1}).eq("grade",12).eq("id",data.id).eq("revision",data.revision).not("published_at","is",null).select("id").maybeSingle();
  if(result.error || !result.data) throw new Error("Unpublish failed. Reload the draft.");
  return {revision:data.revision+1};
 });
