import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthGate";
import { Button } from "@/components/ui/button";

type Plan={date:string;minutes:number;tasks:{topic:string;minutes:number;activity:string}[]};

export function PersonalizedStudyPlan({grade}:{grade:10|11|12}){
  const {session}=useAuth();
  const token=session?.access_token;
  const url=`/api/study-plan?mode=ai&grade=${grade}`;
  const [plan,setPlan]=useState<Plan|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [open,setOpen]=useState(false);

  useEffect(()=>{
    setPlan(null);
    setError("");
    if(!token || !open)return;
    const controller=new AbortController();
    void fetch(url,{headers:{Authorization:"Bearer "+token},signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw Error("Saved study plan unavailable.");
        const result=await response.json();
        if(!controller.signal.aborted)setPlan(result.plan);
      }).catch(err=>{if(!controller.signal.aborted)setError(err.message);});
    return ()=>controller.abort();
  },[url,token,open]);

  async function generate(){
    if(!token || busy || plan)return;
    setBusy(true);
    setError("");
    try{
      const response=await fetch(url,{
        method:"POST",headers:{Authorization:"Bearer "+token,"Idempotency-Key":crypto.randomUUID()},
      });
      const result=await response.json();
      if(!response.ok)throw Error(result.message??result.error??"Study plan unavailable.");
      setPlan(result.plan);
    }catch(err){setError(err instanceof Error?err.message:"Study plan unavailable.");}
    finally{setBusy(false);}
  }

  if(!token)return null;
  return <details className="my-4 rounded-xl border p-4" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-medium">Personalized study plan</summary>
    {plan ? <ol className="mt-3 list-decimal space-y-2 pl-5">{plan.tasks.map((task,index)=>
      <li key={index}><strong>{task.topic} · {task.minutes} min</strong><p>{task.activity}</p></li>
    )}</ol> : <Button className="mt-3" disabled={busy} onClick={()=>void generate()}>{busy?"Preparing plan…":"Generate today’s plan"}</Button>}
    {error&&<p role="alert" className="mt-2 text-sm">{error}</p>}
  </details>;
}
