import { createFileRoute } from "@tanstack/react-router";
import { requireUser } from "@/lib/api-guard.server";

export async function adminPilot(request:Request):Promise<Response>{
 const user=await requireUser(request,{enforceAccountStatus:true,reportServiceErrors:true});
 if(user instanceof Response)return user;
 const action=new URL(request.url).searchParams.get("action")??"";
 if(action==="published"||action==="published-voice"){const {pilotRequest}=await import("../../../prototype/native-chalk/server");return pilotRequest(request,user.userId,action,false,false)}
 const token=request.headers.get("authorization")!;
 const authorized=await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/is_admin`,{
  method:"POST",headers:{Authorization:token,apikey:process.env.SUPABASE_PUBLISHABLE_KEY??"","Content-Type":"application/json"},
  body:JSON.stringify({_user_id:user.userId})
 }).catch(()=>null);
 if(!authorized?.ok || await authorized.json().catch(()=>false)!==true)return Response.json({error:"Admins only"},{status:403});
 const {pilotRequest}=await import("../../../prototype/native-chalk/server");
 return pilotRequest(request,user.userId,action);
}
export const Route=createFileRoute("/api/native-chalk")({
 server:{handlers:{GET:({request})=>adminPilot(request),POST:({request})=>adminPilot(request)}}
});
