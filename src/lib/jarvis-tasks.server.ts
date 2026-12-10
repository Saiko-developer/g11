import { randomUUID } from "node:crypto";
import { audioDb } from "./permanent-audio/store.server";
import { grade12BoardSection,saveJarvisMissingBoard } from "./classroom/grade12-board.server";
import { whiteboardBatchPlan } from "./classroom/grade12-board";
import { generateGrade12BoardBatch } from "./classroom/teaching-script-generation.server";
import type { Grade12Skill } from "@/data/grade12/syllabus";

type Item={id:string;hash:string;state:"pending"|"saved"|"existing"|"stale";};
type Event={at:string;message:string};
type Mission={id:string;owner_id:string;unit:number;skill:Grade12Skill;state:string;items:Item[];events:Event[];lease_token:string|null;lease_until:string|null;created_at:string;updated_at:string};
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
export async function runMission(owner:string,id:string,maxClips=5){
 if(!Number.isInteger(maxClips)||maxClips<1||maxClips>5)throw Error("Invalid batch limit");
 const task=await readTask(owner,id);
 if(task.state==="completed")return publicTask(task);
 if(task.state==="running"&&task.lease_until&&Date.parse(task.lease_until)>Date.now())throw Error("Mission already running.");
 const token=randomUUID();
 // Conditional update is a cross-instance compare-and-set. Lease outlasts the bounded AI request.
 let claim=table().update({state:"running",lease_token:token,lease_until:new Date(Date.now()+180000).toISOString(),updated_at:stamp()}).eq("id",id).eq("owner_id",owner).eq("state",task.state);
 claim=task.lease_token?claim.eq("lease_token",task.lease_token):claim.is("lease_token",null);
 const {data,error}=await claim.select("id").maybeSingle();
 if(error||!data)throw Error("Mission could not be claimed; refresh and retry.");
 let writeQueue:Promise<void>=Promise.resolve();
 const persist=(state:string,release=false)=>{
 const write=async()=>{
  const {data,error}=await table().update({items:task.items,events:task.events,state,updated_at:stamp(),...(release?{lease_token:null,lease_until:null}:{})}).eq("id",id).eq("lease_token",token).select("id").maybeSingle();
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
  log(task,task.state==="completed"?"Mission finished. Drafts await review; stale clips require a new mission.":"Batch finished. Resume for the next batch.");
 }catch{
  task.state="failed";log(task,"Batch interrupted. Saved drafts are retained; resume to reconcile missing clips.");
 }
 await persist(task.state,true);
 return publicTask(await readTask(owner,id));
}
