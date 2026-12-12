import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Grade12BoardSupport } from "@/lib/classroom/grade12-board";

type Snapshot={narrationHash:string;draft:Grade12BoardSupport|null;approved:Grade12BoardSupport|null};

export function ClipBoardReview({clip,studio}:{clip:string;studio:boolean}){
  const [state,setState]=useState<Snapshot|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function request(action?:"generate"|"import"|"approve"){
    if(action && !window.confirm(action==="approve"
      ? (studio?"Approve this Studio whiteboard for transfer?":"Approve this whiteboard for Academy classroom use?")
      : action==="generate"?"Generate one missing whiteboard draft?":"Import the approved Studio whiteboard for review?"))return;
    setBusy(true);
    setError("");
    try{
      const response=await fetch("/api/classroom-clip-board",{method:"POST",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({
          clip,...(action&&state?{action,narrationHash:state.narrationHash,confirmed:true}:{}),
        })});
      const result=await response.json();
      if(!response.ok)throw Error(result.error??"Classroom board unavailable");
      setState(result);
    }catch(err){setError(err instanceof Error?err.message:"Classroom board unavailable");}
    finally{setBusy(false);}
  }
  const board=state?.approved??state?.draft;
  return <details className="mt-2 rounded border p-2" onToggle={event=>{
    if(event.currentTarget.open&&!state&&!busy)void request();
  }}>
    <summary className="cursor-pointer text-sm">Whiteboard review</summary>
    {error&&<p role="alert">{error}</p>}
    {busy&&<p role="status">Checking whiteboard…</p>}
    {board&&<div className="my-2 space-y-1">
      <strong>{board.title} · {state?.approved?"Approved":"Draft"}</strong>
      <ul>{board.notes.map((note,i)=><li key={i}>{note}</li>)}</ul>
      {board.focus.length>0&&<p>{board.focus.join(" · ")}</p>}
      {board.formulas.map((formula,i)=><p key={i}>{formula}</p>)}
      {board.parts?.length ? <p>{board.parts.map(part=>part.text).join(" ")}</p> : null}
      {board.example&&<p>{board.example}</p>}
      {board.incorrect&&<p>{board.incorrect}</p>}
      {board.check&&<p>{board.check}</p>}
    </div>}
    {state&&!board&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void request(studio?"generate":"import")}>
      {studio?"Generate missing draft":"Import approved Studio board"}
    </Button>}
    {state?.draft&&!state.approved&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void request("approve")}>Approve whiteboard</Button>}
  </details>;
}
