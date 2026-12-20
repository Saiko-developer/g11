import { createHash } from "node:crypto";
import { z } from "zod";
import { directorTimingSchema } from "./director-timing";
import { generatedPagesSchema, directorPagesSchema } from "./validated";
export const chalkRecordSchema=z.object({kind:z.literal("chalk-pages-v1"),pages:generatedPagesSchema});
export const chalkHash=(clip:string,hash:string)=>createHash("sha256").update(JSON.stringify(["chalk-pages-v1",clip,hash])).digest("hex");

export const directorRecordSchema=z.object({
  kind:z.literal("intelligent-director-v1"),
  sourceHash:z.string().regex(/^[a-f0-9]{64}$/),
  targetHash:z.string().regex(/^[a-f0-9]{64}$/),
  mode:z.enum(["whiteboard","complete"]),
  audioVersion:z.string(),
  narration:z.string().max(24000),
  pages:directorPagesSchema,
  timing:directorTimingSchema.optional(),
  approvedAt:z.string(),
});
export const directorHash=(clip:string,record:z.infer<typeof directorRecordSchema>)=>createHash("sha256").update(JSON.stringify(["intelligent-director-v1",clip,record])).digest("hex");
