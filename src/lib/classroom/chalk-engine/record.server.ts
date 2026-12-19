import { createHash } from "node:crypto";
import { z } from "zod";
import { generatedPagesSchema } from "./validated";
export const chalkRecordSchema=z.object({kind:z.literal("chalk-pages-v1"),pages:generatedPagesSchema});
export const chalkHash=(clip:string,hash:string)=>createHash("sha256").update(JSON.stringify(["chalk-pages-v1",clip,hash])).digest("hex");
