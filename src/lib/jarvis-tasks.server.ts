import { randomUUID } from "node:crypto";
import { audioDb } from "./permanent-audio/store.server";
import { grade12BoardSection,saveJarvisMissingBoard } from "./classroom/grade12-board.server";
import { whiteboardBatchPlan } from "./classroom/grade12-board";
import { generateGrade12BoardBatch } from "./classroom/teaching-script-generation.server";
import type { Grade12Skill } from "@/data/grade12/syllabus";

type Item={id:string;hash:string;state:"pending"|"saved"|"existing"|"stale";};
type Event={at:string;message:string};
type Mission={background_remaining?:number;background_until?:string|null;id:string;owner_id:string;unit:number;skill:Grade12Skill;state:string;items:Item[];events:Event[];lease_token:string|null;lease_until:string|null;created_at:string;updated_at:string};
const table=()=>audioDb().from("jarvis_tasks");
const stamp=()=>new Date().toISOString();
const log=(task:Mission,message:string)=>{task.events=[...task.events,{at:stamp(),message:message.slice(0,500)}].slice(-100);};
const publicTask=({owner_id:_owner,lease_token:_lease,...task}:Mission)=>task;
const dbError=()=>Error("Mission storage unavailable. Apply the JARVIS database migration and retry.");
async function readTask(owner:string,id:string){
 const {data,error}=await table().select("*").eq("id",id).eq("owner_id",owner).maybeSingle();
 if(error)throw dbError();
 if(!data)throw Error("Mission not found");
 return data as Mission;
}
export async function listMissions(owner:string){
 const {data,error}=await table().select("*").eq("owner_id",owner).order("created_at",{ascending:false}).limit(30);
 if(error)throw dbError();
 return (data as Mission[]).map(publicTask);
}
export async function createMission(owner:string,unit:number,skill:Grade12Skill){
 const entries=await grade12BoardSection(unit,skill,true,unit===1&&skill==="reading");
 const items:Item[]=entries.filter(e=>e.registered&&!e.support&&!e.generatedDraft&&!e.preparedDraft).map(e=>({id:e.id,hash:e.narrationHash,state:"pending"}));
 if(!items.length)throw Error("No registered missing whiteboards in this section.");
 const {data,error}=await table().insert({owner_id:owner,unit,skill,items,events:[{at:stamp(),message:"Mission created: "+items.length+" missing registered clips."}]}).select("*").single();
 if(error)throw Error(error.code==="23505"?"An unfinished mission already exists for this section. Resume it first.":dbError().message);
 return publicTask(data as Mission);
}
export async function runMission(owner:string,id:string,maxClips=5,background=false){
 if(!Number.isInteger(maxClips)||maxClips<1||maxClips>5)throw Error("Invalid batch limit");
 const task=await readTask(owner,id);
 if(task.state==="completed")return publicTask(task);
 if(background){
  if(!task.background_remaining||!task.background_until||Date.parse(task.background_until)<=Date.now())throw Error("Background authorization expired or exhausted.");
  maxClips=Math.min(maxClips,task.background_remaining);
 }else if((task.background_remaining??0)>0)throw Error("Pause background authorization before manual execution.");
 if(task.state==="running"&&task.lease_until&&Date.parse(task.lease_until)>Date.now())throw Error("Mission already running.");
 const token=randomUUID();
 // Conditional update is a cross-instance compare-and-set. Lease outlasts the bounded AI request.
 let claim=table().update({...(background?{background_remaining:task.background_remaining!-maxClips}:{}),state:"running",lease_token:token,lease_until:new Date(Date.now()+180000).toISOString(),updated_at:stamp()}).eq("id",id).eq("owner_id",owner).eq("state",task.state);
 if(background)claim=claim.eq("background_remaining",task.background_remaining!).eq("background_until",task.background_until!);
 else if(task.background_remaining!==undefined)claim=claim.eq("background_remaining",0);
 claim=task.lease_token?claim.eq("lease_token",task.lease_token):claim.is("lease_token",null);
 const {data,error}=await claim.select("id").maybeSingle();
 if(error||!data)throw Error("Mission could not be claimed; refresh and retry.");
 let writeQueue:Promise<void>=Promise.resolve();
 const persist=(state:string,release=false)=>{
 const write=async()=>{
  const {data,error}=await table().update({items:task.items,events:task.events,state,updated_at:stamp(),...(release?{lease_token:null,lease_until:null,...(background&&(state==="failed"||state==="completed")?{background_remaining:0,background_until:null}:{})}:{})}).eq("id",id).eq("lease_token",token).select("id").maybeSingle();
  if(error||!data)throw Error("Mission lease or storage unavailable.");
 };
 const next=writeQueue.then(write);writeQueue=next.catch(()=>{});return next;
 };
 try{
  const entries=await grade12BoardSection(task.unit,task.skill,true,task.unit===1&&task.skill==="reading");
  const ready:typeof entries=[];
  for(const item of task.items){
   if(item.state!=="pending")continue;
   const entry=entries.find(e=>e.id===item.id&&e.registered&&e.narrationHash===item.hash);
   if(!entry){item.state="stale";continue;}
   if(entry.support||entry.generatedDraft||entry.preparedDraft){item.state="existing";continue;}
   ready.push(entry);
  }
  const pendingBefore=task.items.filter(i=>i.state==="pending").length;
  const plan=whiteboardBatchPlan(ready.slice(0,maxClips));
  const batch=ready.filter(e=>plan.ids.includes(e.id));
  log(task,"Running "+batch.length+" missing clips.");
  await persist("running");
  if(batch.length){
   const save=async(boards:Awaited<ReturnType<typeof generateGrade12BoardBatch>>)=>{
    for(const board of boards??[]){
     const item=task.items.find(i=>i.id===board.id&&i.state==="pending");
     if(!item)continue;
     item.state=await saveJarvisMissingBoard(task.unit,task.skill,item.id,item.hash,board.support,owner);
     log(task,item.id+" · "+item.state);
    }
    await persist("running"); // Serialize progress writes across provider callbacks.
   };
   const boards=await generateGrade12BoardBatch(batch,task.skill,AbortSignal.timeout(100000),task.unit,undefined,a=>{log(task,a.modelId+" · "+a.outcome+" · "+a.reason);},save);
   if(!boards)throw Error("No configured whiteboard provider.");
   await save(boards);
  }
  task.state=task.items.some(i=>i.state==="pending")?"paused":"completed";
  if(background&&task.state==="paused"&&task.items.filter(i=>i.state==="pending").length>=pendingBefore)task.state="failed";
  log(task,task.state==="failed"?"Background batch made no progress; authorization stopped.":task.state==="completed"?"Mission finished. Drafts await review; stale clips require a new mission.":"Batch finished. Resume for the next batch.");
 }catch{
  task.state="failed";log(task,"Batch interrupted. Saved drafts are retained; resume to reconcile missing clips.");
 }
 await persist(task.state,true);
 return publicTask(await readTask(owner,id));
}

export function backgroundConfigured(){return (process.env.JARVIS_WORKER_SECRET?.length??0)>=32&&process.env.JARVIS_BACKGROUND_ENABLED==="true";}
export async function authorizeBackground(owner:string,id:string,limit?:number){
 if(!backgroundConfigured())throw Error("Background worker is not enabled.");
 const task=await readTask(owner,id);
 if(task.state==="completed"||task.lease_token||(task.background_remaining??0)>0)throw Error("Mission already authorized, running or completed.");
 if(limit!==undefined&&(!Number.isInteger(limit)||limit<1||limit>30))throw Error("Invalid limit.");
 const remaining=Math.min(limit??10000,task.items.filter(i=>i.state==="pending").length);
 if(!remaining)throw Error("No pending clips.");
 const {data,error}=await table().update({background_remaining:remaining,background_until:new Date(Date.now()+86400000).toISOString(),state:"queued",updated_at:stamp()}).eq("id",id).eq("owner_id",owner).eq("state",task.state).eq("background_remaining",0).is("lease_token",null).select("*").maybeSingle();
 if(error||!data)throw Error("Authorization could not be saved. Check migration and mission status.");
 return publicTask(data as Mission);
}
export async function pauseBackground(owner:string,id:string){
 const {error}=await table().update({background_remaining:0,background_until:null}).eq("id",id).eq("owner_id",owner);
 if(error)throw dbError();
}
export async function workOneJarvisMission(){
 if(!backgroundConfigured())throw Error("Background worker disabled");
 // Expired leases are reconciled by an administrator; never silently re-spend reserved capacity.
 const {data,error}=await table().select("*").gt("background_remaining",0).gt("background_until",stamp()).in("state",["queued","paused"]).is("lease_token",null).order("updated_at").limit(1).maybeSingle();
 if(error)throw dbError();
 if(!data)return {status:"idle"};
 const task=data as Mission;
 // Recheck current owner authorization using a database RPC restricted to service role.
 const {data:allowed,error:accessError}=await audioDb().rpc("jarvis_worker_admin_allowed",{p_owner:task.owner_id});
 if(accessError)throw Error("Worker owner verification unavailable");
 if(allowed!==true){await pauseBackground(task.owner_id,task.id);return {status:"owner_not_authorized"};}
 const result=await runMission(task.owner_id,task.id,5,true);
 return {status:result.state,id:result.id,remaining:result.background_remaining};
}
