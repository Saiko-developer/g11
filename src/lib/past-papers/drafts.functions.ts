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
    const result = await db.from("past_paper_drafts").select("id,exam_year,region,paper_code,created_at").eq("grade",12).order("created_at",{ascending:false}).limit(100);
    if(result.error) throw new Error("Could not load drafts. Check database migration.");
    return z.array(z.object({id:z.string(),exam_year:z.number(),region:z.string(),paper_code:z.string(),created_at:z.string()})).parse(result.data);
  });
export const loadPastPaperDraft = createServerFn({ method:"POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.string().uuid().parse)
  .handler(async ({data,context})=>{
    const {assertActiveAdmin}=await import("../admin-account-service.server");
    await assertActiveAdmin(context.supabase);
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    const db=supabaseAdmin as unknown as SupabaseClient;
    const result=await db.from("past_paper_drafts").select("payload").eq("grade",12).eq("id",data).single();
    if(result.error || !result.data) throw new Error("Draft unavailable.");
    return parsePastPaperImport(JSON.stringify(result.data.payload));
  });
