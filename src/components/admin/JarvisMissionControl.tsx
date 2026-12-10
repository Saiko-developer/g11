import {useEffect,useRef,useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useQuery} from "@tanstack/react-query";
import {jarvisListMissions,jarvisCreateMission,jarvisRunMission} from "@/lib/jarvis.functions";
const button="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-sm text-cyan-100 disabled:opacity-40";
const skills=["reading","vocabulary","grammar","listening","speaking","writing"] as const;
export type MissionScope={unit:number;skill:typeof skills[number];limit?:number};
export function JarvisMissionControl({proposal,onClearProposal,onSelectScope}:{proposal?:MissionScope|null;onClearProposal?:()=>void;onSelectScope?:(scope:MissionScope)=>void}={}){
 const list=useServerFn(jarvisListMissions),create=useServerFn(jarvisCreateMission),run=useServerFn(jarvisRunMission);
 const [unit,setUnit]=useState(proposal?.unit??1),[skill,setSkill]=useState<typeof skills[number]>(proposal?.skill??"reading");
 const [limit,setLimit]=useState<number>(proposal?.limit??0);
 const [runCounts,setRunCounts]=useState<Record<string,number>>({});
 const stop=useRef(false),running=useRef(false),mounted=useRef(true);
 const [auto,setAuto]=useState(false),[pausing,setPausing]=useState(false),[eta,setEta]=useState<number|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;stop.current=true;};},[]);
 useEffect(()=>{if(proposal){setUnit(proposal.unit);setSkill(proposal.skill);setLimit(proposal.limit??0);}},[proposal]);
 const [busy,setBusy]=useState(""),[error,setError]=useState("");
 const query=useQuery({queryKey:["jarvis-missions"],queryFn:()=>list(),retry:false,refetchInterval:busy?2000:5000});
 async function action(key:string,fn:()=>Promise<unknown>){
  if(busy)return;
  setBusy(key);setError("");
  try{await fn();}catch(e){setError(e instanceof Error?e.message:"Mission request failed.");}
  finally{setBusy("");void query.refetch();}
 }
 async function execute(id:string,continuous:boolean,cap=0){
  if(running.current||busy)return;
  running.current=true;stop.current=false;setBusy(id);setAuto(continuous);setPausing(false);setError("");setEta(null);
  let count=0,totalMs=0,allocated=0;
  try{
   for(let batch=0;batch<100;batch++){
    if(stop.current||!mounted.current)break;
    const before=Date.now();
    const prior=await list();
    const previous=prior.find(t=>t.id===id);
    if(!previous||previous.state==="completed"||stop.current)break;
    const maxClips=cap>0?Math.min(5,cap-allocated):5;
    if(maxClips<=0)break;
    // Charge the selected request size against the cap, even when a clip fails or becomes stale.
    allocated+=maxClips;
    const result=await run({data:{id,maxClips}});
    const left=result.items.filter(i=>i.state==="pending").length;
    const advanced=previous.items.filter(i=>i.state==="pending").length-left;
    count+=Math.max(0,advanced);totalMs+=Date.now()-before;
    if(!mounted.current)break;
    if(count>0)setEta(Math.ceil(Math.min(left,cap>0?Math.max(0,cap-allocated):left)*totalMs/count/1000));
    await query.refetch();
    if(!continuous||stop.current||result.state==="completed"||result.state==="failed"||advanced<=0||(cap>0&&allocated>=cap))break;
   }
  }catch(e){if(mounted.current)setError(e instanceof Error?e.message:"Mission execution failed.");}
  finally{running.current=false;if(mounted.current){setBusy("");setAuto(false);setPausing(false);setEta(null);void query.refetch();}}
 }
 return <div className="space-y-4">
  <div className="rounded-lg border border-cyan-400/20 p-4 space-y-3">
   <h3 className="font-semibold text-cyan-200">Whiteboard Agent · Grade 12</h3>
   <p className="text-xs text-slate-400">Create a saved mission for missing registered clips only. Run up to five per request using V5, or continue automatically while this page remains open. Drafts require Teacher Setup approval. Unit 1 Reading uses split clips. Generation can consume provider quota, including Gemini fallback.</p>
   {proposal&&<p role="status" className="text-sm text-cyan-200">Proposed mission from chat: Grade 12 Unit {proposal.unit} {proposal.skill}. {proposal.limit?` Generate at most ${proposal.limit} clips, then stop.`:" All remaining clips."} Confirm the scope below. <button className={button} onClick={onClearProposal}>Dismiss</button></p>}
   <div className="flex flex-wrap items-end gap-2">
    <label className="text-xs">Unit<select className="block rounded border bg-background p-2" value={unit} onChange={e=>setUnit(Number(e.target.value))} disabled={!!busy}>{Array.from({length:12},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label>
    <label className="text-xs">Section<select className="block rounded border bg-background p-2" value={skill} onChange={e=>setSkill(e.target.value as typeof skill)} disabled={!!busy}>{skills.map(s=><option key={s}>{s}</option>)}</select></label>
    <label className="text-xs">Clip limit<select className="block rounded border bg-background p-2" value={limit} onChange={e=>setLimit(Number(e.target.value))} disabled={!!busy}><option value={0}>All remaining</option>{Array.from({length:30},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select></label>
    <button className={button} disabled={!!busy||query.isError} onClick={()=>void action("create",async()=>{
      const existing=query.data?.find(t=>t.unit===unit&&t.skill===skill&&t.state!=="completed");
      const task=existing??await create({data:{unit,skill}});
      setRunCounts(old=>({...old,[task.id]:limit}));onSelectScope?.({unit,skill,limit:limit||undefined});onClearProposal?.();
    })}>{busy==="create"?"Planning…":query.data?.some(t=>t.unit===unit&&t.skill===skill&&t.state!=="completed")?"Select existing mission":"Create mission"}</button>
    <button className={button} onClick={()=>void query.refetch()}>Refresh</button>
   </div>
  </div>
  {query.isError&&<p role="alert" className="text-sm text-amber-200">Mission storage unavailable. Apply the JARVIS migration to the active Academy database, then refresh.</p>}
  {error&&<p role="alert" className="text-sm text-amber-200">{error}</p>}
  {query.isPending&&<p className="text-sm text-slate-400">Loading saved missions…</p>}
  {query.data?.length===0&&<p className="text-sm text-slate-400">No saved missions yet.</p>}
  {query.data?.map(task=>{
   const pending=task.items.filter(i=>i.state==="pending").length,saved=task.items.filter(i=>i.state==="saved").length,existing=task.items.filter(i=>i.state==="existing").length,stale=task.items.filter(i=>i.state==="stale").length;
   const cap=runCounts[task.id]??(proposal?.unit===task.unit&&proposal.skill===task.skill?proposal.limit??0:0);
   const locked=task.state==="running"&&!!task.lease_until&&Date.parse(task.lease_until)>Date.now();
   return <section key={task.id} className="space-y-3 rounded-lg border border-cyan-400/20 p-4">
    <div className="flex flex-wrap justify-between gap-2"><strong>Unit {task.unit} · {task.skill}</strong><span className="text-xs uppercase text-cyan-300">{task.state}</span></div>
    <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">{[["Saved",saved],["Existing",existing],["Pending",pending],["Stale",stale]].map(([label,n])=><div key={label} className="rounded border border-cyan-400/15 p-2"><p className="text-xs text-slate-400">{label}</p><p className="text-xl text-cyan-200">{n}</p></div>)}</div>
    <progress className="h-2 w-full accent-cyan-400" value={task.items.length-pending} max={Math.max(1,task.items.length)}/>
    <div className="flex flex-wrap items-center gap-2"><label className="text-xs">Run limit<select className="ml-1 rounded border bg-background p-1" disabled={!!busy||locked} value={cap} onChange={e=>{const n=Number(e.target.value);setRunCounts(old=>({...old,[task.id]:n}));onSelectScope?.({unit:task.unit,skill:task.skill,limit:n||undefined});}}><option value={0}>All remaining</option>{Array.from({length:30},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select></label><button className={button} disabled={!!busy||locked||task.state==="completed"} onClick={()=>{onSelectScope?.({unit:task.unit,skill:task.skill,limit:cap||undefined});void execute(task.id,false,cap);}}>{busy===task.id?"Executing…":locked?"Running":task.state==="queued"?"Start next batch":"Resume next batch"}</button><button className={button} disabled={!!busy||locked||task.state==="completed"} onClick={()=>{onSelectScope?.({unit:task.unit,skill:task.skill,limit:cap||undefined});void execute(task.id,true,cap);}}>{cap?`Generate up to ${cap} then stop`:"Auto continue"}</button>{busy===task.id&&auto&&<button className={button} disabled={pausing} onClick={()=>{stop.current=true;setPausing(true);}}>{pausing?"Pausing after batch…":"Pause after batch"}</button>}<a className={button} href="/admin?panel=teaching">Review drafts</a></div>
    {busy===task.id&&auto&&eta!==null&&<p className="text-xs text-slate-400">Estimated remaining time: {Math.ceil(eta/60)} min · based on completed batches</p>}
    {task.state==="running"&&<p className="text-xs text-cyan-300">V5 batch running · provider outcomes appear as clips finish.</p>}
    <details open={busy===task.id||undefined}><summary className="cursor-pointer text-xs text-cyan-300">Activity log</summary><div className="mt-2 max-h-56 space-y-1 overflow-auto text-xs text-slate-400">{task.events.slice().reverse().map((e,i)=><p key={i}>{new Date(e.at).toLocaleString()} · {e.message}</p>)}</div></details>
   </section>;
  })}
  <p className="text-xs text-slate-400">Missions persist across reloads. Auto continue stops when this page is closed or you navigate away, after the current request. Failed or stalled batches stop for review. Expired leases can be reclaimed.</p>
 </div>;
}
