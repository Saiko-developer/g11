import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {z} from "zod";
import {actions,type Reply} from "./companion";
const profile=z.object({saved:z.number().int().min(0).max(100000),pending:z.number().int().min(0).max(100000),mastered:z.number().int().min(0).max(100000),due:z.number().int().min(0).max(100000),weak:z.array(z.object({topic:z.string().max(100),count:z.number().int().min(0).max(100000)})).max(5),reviewed:z.number().int().min(0).max(100000),total:z.number().int().min(0).max(100000),streak:z.number().int().min(0).max(100000),hasPlan:z.boolean(),minutes:z.number().nullable()});
const output=z.object({text:z.string().trim().min(1).max(2500),action:z.enum(actions)});
export const askCompanion=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({message:z.string().trim().min(1).max(1500),profile,history:z.array(z.object({role:z.enum(["user","assistant"]),content:z.string().max(2500)})).max(6)}).parse).handler(async({data,context}):Promise<Reply>=>{
 const access=await context.supabase.rpc("my_access");
 if(access.error||(access.data as {status?:string}|null)?.status!=="active")throw Error("Active account required.");
 // Admin-only external provider pilot until a durable quota and privacy policy are approved.
 if(!(access.data as {is_admin?:boolean}|null)?.is_admin)throw Error("AI chat pilot is available to admins only.");
 const {askFreeCompanion}=await import("./companion-brain.server");
 const result=await askFreeCompanion(data);
 const parsed=output.parse(result.reply);
 return {...parsed,source:"openrouter",model:result.model};
});
