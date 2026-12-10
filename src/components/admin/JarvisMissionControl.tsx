import {useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useQuery} from "@tanstack/react-query";
import {jarvisListMissions,jarvisCreateMission,jarvisRunMission} from "@/lib/jarvis.functions";
const button="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-sm text-cyan-100 disabled:opacity-40";
const skills=["reading","vocabulary","grammar","listening","speaking","writing"] as const;
export function JarvisMissionControl(){
 const list=useServerFn(jarvisListMissions),create=useServerFn(jarvisCreateMission),run=useServerFn(jarvisRunMission);
 const [unit,setUnit]=useState(1),[skill,setSkill]=useState<typeof skills[number]>("reading");
 const [busy,setBusy]=useState(""),[error,setError]=useState("");
 const query=useQuery({queryKey:["jarvis-missions"],queryFn:()=>list(),retry:false,refetchInterval:busy?5000:false});
 async function action(key:string,fn:()=>Promise<unknown>){
  if(busy)return;
  setBusy(key);setError("");
  try{await fn();}catch(e){setError(e instanceof Error?e.message:"Mission request failed.");}
  finally{setBusy("");void query.refetch();}
 }
 return <div className="space-y-4">
  <div className="rounded-lg border border-cyan-400/20 p-4 space-y-3">
   <h3 className="font-semibold text-cyan-200">Whiteboard Agent · Grade 12</h3>
   <p className="text-xs text-slate-400">Create a saved mission for missing registered clips only. Run up to five per request using V5; drafts require Teacher Setup approval. Unit 1 Reading uses split clips. Generation can consume provider quota, including Gemini fallback.</p>
   <div className="flex flex-wrap items-end gap-2">
    <label className="text-xs">Unit<select className="block rounded border bg-background p-2" value={unit} onChange={e=>setUnit(Number(e.target.value))} disabled={!!busy}>{Array.from({length:12},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label>
    <label className="text-xs">Section<select className="block rounded border bg-background p-2" value={skill} onChange={e=>setSkill(e.target.value as typeof skill)} disabled={!!busy}>{skills.map(s=><option key={s}>{s}</option>)}</select></label>
    <button className={button} disabled={!!busy||query.isError} onClick={()=>void action("create",()=>create({data:{unit,skill}}))}>{busy==="create"?"Planning…":"Create mission"}</button>
    <button className={button} onClick={()=>void query.refetch()}>Refresh</button>
   </div>
  </div>
  {query.isError&&<p role="alert" className="text-sm text-amber-200">Mission storage unavailable. Apply the JARVIS migration to the active Academy database, then refresh.</p>}
  {error&&<p role="alert" className="text-sm text-amber-200">{error}</p>}
  {query.isPending&&<p className="text-sm text-slate-400">Loading saved missions…</p>}
  {query.data?.length===0&&<p className="text-sm text-slate-400">No saved missions yet.</p>}
  {query.data?.map(task=>{
   const pending=task.items.filter(i=>i.state==="pending").length,saved=task.items.filter(i=>i.state==="saved").length,existing=task.items.filter(i=>i.state==="existing").length,stale=task.items.filter(i=>i.state==="stale").length;
   const locked=task.state==="running"&&!!task.lease_until&&Date.parse(task.lease_until)>Date.now();
   return <section key={task.id} className="space-y-3 rounded-lg border border-cyan-400/20 p-4">
    <div className="flex flex-wrap justify-between gap-2"><strong>Unit {task.unit} · {task.skill}</strong><span className="text-xs uppercase text-cyan-300">{task.state}</span></div>
    <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">{[["Saved",saved],["Existing",existing],["Pending",pending],["Stale",stale]].map(([label,n])=><div key={label} className="rounded border border-cyan-400/15 p-2"><p className="text-xs text-slate-400">{label}</p><p className="text-xl text-cyan-200">{n}</p></div>)}</div>
    <progress className="h-2 w-full accent-cyan-400" value={task.items.length-pending} max={Math.max(1,task.items.length)}/>
    <div className="flex flex-wrap gap-2"><button className={button} disabled={!!busy||locked||task.state==="completed"} onClick={()=>void action(task.id,()=>run({data:{id:task.id}}))}>{busy===task.id?"Executing…":locked?"Running":task.state==="queued"?"Start next batch":"Resume next batch"}</button><a className={button} href="/admin?panel=teaching">Review drafts</a></div>
    <details><summary className="cursor-pointer text-xs text-cyan-300">Activity log</summary><div className="mt-2 max-h-56 space-y-1 overflow-auto text-xs text-slate-400">{task.events.slice().reverse().map((e,i)=><p key={i}>{new Date(e.at).toLocaleString()} · {e.message}</p>)}</div></details>
   </section>;
  })}
  <p className="text-xs text-slate-400">Missions persist across reloads. Execution is request-bound; resume manually after each batch. Expired leases can be reclaimed. Chat remains read-only.</p>
 </div>;
}
