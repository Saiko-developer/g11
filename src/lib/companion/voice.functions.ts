import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {z} from "zod";
const locale=z.enum(["my-MM","en-US"]);
export const companionTranscribe=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({wav:z.string().min(60).max(900000).regex(/^[A-Za-z0-9+/]+={0,2}$/),locale}).parse).handler(async({data,context})=>{
 const access=await context.supabase.rpc("my_access");const a=access.data as {status?:string;is_admin?:boolean}|null;
 if(access.error||a?.status!=="active"||!a.is_admin)throw Error("Admin voice pilot only.");
 const {transcribe}=await import("./voice.server");return transcribe(data.wav,data.locale);
});
export const companionSpeak=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({text:z.string().trim().min(1).max(1200),locale}).parse).handler(async({data,context})=>{
 const access=await context.supabase.rpc("my_access");const a=access.data as {status?:string;is_admin?:boolean}|null;
 if(access.error||a?.status!=="active"||!a.is_admin)throw Error("Admin voice pilot only.");
 const {speak}=await import("./voice.server");return speak(data.text,data.locale);
});
