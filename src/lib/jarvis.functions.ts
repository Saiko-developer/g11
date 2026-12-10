import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const gradeSchema = z.union([z.literal(10), z.literal(11), z.literal(12)]);
const scopeSchema = z.object({ grade: gradeSchema, unit: z.number().int().min(1).max(12) });
const historySchema = z.array(z.object({ role: z.enum(["user","assistant"]), content: z.string().max(4000) })).max(8);

export const jarvisSnapshot = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .handler(async ({context}) => {
    const {assertActiveAdmin} = await import("./admin-account-service.server");
    await assertActiveAdmin(context.supabase);
    const {readJarvisSnapshot} = await import("./jarvis-intelligence.server");
    return readJarvisSnapshot();
  });

export const jarvisInspectUnit = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator(scopeSchema.parse)
  .handler(async ({data,context}) => {
    const {assertActiveAdmin} = await import("./admin-account-service.server");
    await assertActiveAdmin(context.supabase);
    const {inspectJarvisUnit} = await import("./jarvis-intelligence.server");
    return inspectJarvisUnit(data.grade,data.unit);
  });

export const jarvisAsk = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({command:z.string().trim().min(1).max(3000), history:historySchema}).parse)
  .handler(async ({data,context}) => {
    const {assertActiveAdmin} = await import("./admin-account-service.server");
    await assertActiveAdmin(context.supabase);
    const {runJarvisBrain} = await import("./jarvis-intelligence.server");
    return runJarvisBrain(data.command,data.history);
  });
