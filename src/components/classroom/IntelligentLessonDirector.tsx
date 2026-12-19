import { useState, useEffect, useRef, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Whiteboard } from "@/lib/classroom/chalk-engine/whiteboard";
import { directorDraftSchema, type DirectorSkill } from "@/lib/classroom/chalk-engine/lesson-director";
import { cueFraction, cueClock, visualTimeline, visibleAt } from "@/lib/classroom/chalk-timeline";
import type { ReadingTiming } from "@/lib/classroom/reading-cues";
type Clip={id:string;order:number;text:string;narrationHash:string;audioApproved:boolean;readingTiming?:ReadingTiming};
const palette={"--wb-ink":"#253e37","--wb-blue":"#235fa4","--wb-red":"#ad3d44","--wb-green":"#1c7857","--wb-orange":"#b56b1c","--wb-purple":"#70449c"} as CSSProperties;
export function IntelligentLessonDirector({skill,clips}:{skill:DirectorSkill;clips:Clip[]}){
  const eligible=clips.filter(c=>c.audioApproved);
  const [id,setId]=useState("");
  const clip=eligible.find(c=>c.id===id)??eligible[0];
  const [mode,setMode]=useState<"whiteboard"|"complete">("whiteboard");
  const [narration,setNarration]=useState("");
  const [json,setJson]=useState("");
  const [version,setVersion]=useState("");
  const [position,setPosition]=useState(0);
  const [validated,setValidated]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [attempts,setAttempts]=useState<{provider:string;model:string;reason:string}[]>([]);
  const request=useRef<AbortController|null>(null);
  const [loadAudio,setLoadAudio]=useState(false);
  const [audioSrc,setAudioSrc]=useState("");
  const [duration,setDuration]=useState(0);
  const [seconds,setSeconds]=useState(0);
  const [audioError,setAudioError]=useState("");
  const audio=useRef<HTMLAudioElement>(null);
  useEffect(()=>{
    setAudioSrc("");setDuration(0);setSeconds(0);setAudioError("");
    if(!loadAudio||mode!=="whiteboard"||!version)return;
    const abort=new AbortController();let objectUrl="";
    void fetch("/api/audio-manager?version="+encodeURIComponent(version),{signal:abort.signal})
      .then(async response=>{
        if(!response.ok)throw Error("Approved MP3 unavailable");
        const blob=await response.blob();
        if(abort.signal.aborted)return;
        objectUrl=URL.createObjectURL(blob);setAudioSrc(objectUrl);
      }).catch(e=>{if(!abort.signal.aborted)setAudioError(e instanceof Error?e.message:"Audio unavailable");});
    return()=>{abort.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[loadAudio,version,mode]);
  useEffect(()=>{request.current?.abort();request.current=null;setBusy(false);setJson("");setNarration("");setVersion("");setLoadAudio(false);setValidated(false);setMessage("");setAttempts([]);setPosition(0);return ()=>request.current?.abort();},[clip?.id,clip?.narrationHash,mode,skill]);
  let draft:ReturnType<typeof directorDraftSchema.safeParse>|undefined;
  try{draft=directorDraftSchema.safeParse({narration,pages:JSON.parse(json)});}catch{}
  const parsed=draft?.success?draft.data:null;
  const approvedTiming=clip?.readingTiming?.versionId===version?clip.readingTiming:undefined;
  const reviewed=approvedTiming?.approved?approvedTiming.cues.map((cue,i)=>({anchor:cue.anchor,startSeconds:approvedTiming.approved![i]})):[];
  const clock=cueClock(narration,duration,reviewed);
  const hasAudio=!!audioSrc&&duration>0;
  const current=parsed?.pages.reduce((p,page,i)=>{
    const start=page.anchor?(hasAudio?clock(page.anchor):cueFraction(narration,page.anchor)):0;
    return start!==null&&start<=(hasAudio?seconds:position)?i:p;
  },0)??0;
  const elements=parsed?.pages[current].elements??[];
  const items=hasAudio?visibleAt(visualTimeline(elements.map(el=>({el,anchors:[el.cue]})),narration,duration,reviewed),seconds).filter(x=>x.visible).map(x=>({el:x.item.el,progress:x.progress})):
    elements.filter(e=>!e.cue||(cueFraction(narration,e.cue)??Infinity)<=position).map(el=>({el,progress:1}));
  const run=async(action:"generate"|"validate"|"approve"|"load")=>{
    if(!clip||request.current||(action==="validate"||action==="approve")&&!parsed)return;
    const controller=new AbortController();request.current=controller;setBusy(true);setMessage("");if(action==="generate"||action==="load"){setValidated(false);setJson("");setVersion("");setAttempts([]);setLoadAudio(false);}
    try{
      const response=await fetch("/api/teaching-script?mode=lesson-director&unit=1&skill="+skill,{method:"POST",signal:controller.signal,headers:{"Content-Type":"application/json"},body:JSON.stringify({action,mode,clip:clip.id,hash:clip.narrationHash,...((action==="validate"||action==="approve")?{version,draft:parsed}:{})})});
      const data=await response.json();
      if(controller.signal.aborted)return;
      if(Array.isArray(data.attempts))setAttempts(data.attempts);
      if(!response.ok)throw Error(data.error??"Director request failed");
      if(action==="generate"||action==="load"){const d=directorDraftSchema.parse(data.draft);setNarration(d.narration);setJson(JSON.stringify(d.pages,null,2));setVersion(data.version);setPosition(0);setMessage(data.reviewed?"Loaded the last approved revision. Any edits require fresh validation and approval.":"Draft ready. Review, edit and validate before approval.");}
      else if(action==="validate"){setValidated(true);setMessage("Validation passed. Check the preview and then approve.");}
      else {setValidated(false);setMessage(data.staged?"Approved lesson revision staged. Copy narration to Audio Manager and approve matching new audio separately. Current classroom is unchanged.":"Approved new visual revision. Reload the classroom to see it; audio and progress unchanged.");}
    }catch(e){if(!controller.signal.aborted)setMessage(e instanceof Error?e.message:"Director unavailable");}
    finally{if(request.current===controller){request.current=null;setBusy(false);}}
  };
  return <div className="space-y-3 rounded-xl border p-3">
    <h3 className="font-semibold">Intelligent Lesson Director · Grade 12 pilot</h3>
    <label className="block text-sm">Approved recording <select className="ml-2 max-w-full rounded border bg-background p-1" value={clip?.id??""} disabled={busy} onChange={e=>setId(e.target.value)}>{eligible.map(c=><option key={c.id} value={c.id}>Clip {c.order} · {c.text.slice(0,45)}</option>)}</select></label>
    <label className="block text-sm">Generation mode <select className="ml-2 rounded border bg-background p-1" value={mode} disabled={busy} onChange={e=>setMode(e.target.value as typeof mode)}><option value="whiteboard">Regenerate Whiteboard Only</option><option value="complete">Generate Complete Lesson</option></select></label>
    <p className="text-xs text-muted-foreground">{mode==="whiteboard"?"Uses the exact approved narration and the existing MP3. No AI provider needed.":"Joint AI narration and visual cues. New audio and classroom replacement require separate review; no MP3 is generated here."}</p>
    <Button type="button" disabled={busy||!clip} onClick={()=>void run("generate")}>{busy?"Working…":"Generate draft"}</Button>
    <Button type="button" variant="outline" disabled={busy||!clip} onClick={()=>void run("load")}>Load last approved revision</Button>
    {busy&&<Button variant="outline" onClick={()=>{request.current?.abort();request.current=null;setBusy(false);}}>Cancel</Button>}
    {!clip&&<p className="text-sm">No exact approved audio available in this view.</p>}
    {message&&<p role="status" className="text-sm">{message}</p>}
    {attempts.map((a,i)=><p key={i} className="text-xs">{a.provider} · {a.model} · {a.reason}</p>)}
    {version&&<><label className="block text-sm">Narration<textarea className="mt-1 block w-full rounded border bg-background p-2" rows={7} readOnly={mode==="whiteboard"||busy} value={narration} onChange={e=>{setNarration(e.target.value);setValidated(false);}}/></label>
      {mode==="complete"&&<Button variant="outline" type="button" onClick={()=>{void navigator.clipboard.writeText(narration).then(()=>setMessage("Narration copied"),()=>setMessage("Copy manually from the narration field."));}}>Copy narration for Audio Manager</Button>}
      {mode==="whiteboard"&&<div className="space-y-2">
        {!loadAudio&&<Button type="button" variant="outline" disabled={busy} onClick={()=>setLoadAudio(true)}>Preview with approved MP3</Button>}
        {loadAudio&&!audioSrc&&!audioError&&<p role="status" className="text-xs">Loading approved MP3…</p>}
        {audioError&&<p role="alert" className="text-xs">{audioError} <button type="button" onClick={()=>setLoadAudio(false)}>Retry</button></p>}
        {audioSrc&&<audio ref={audio} src={audioSrc} controls className="w-full" onLoadedMetadata={e=>{const d=e.currentTarget.duration;if(Number.isFinite(d)&&d>0)setDuration(d);}} onTimeUpdate={e=>setSeconds(e.currentTarget.currentTime)} onSeeked={e=>setSeconds(e.currentTarget.currentTime)} onError={()=>setAudioError("Could not play the existing recording.")}/>}
      </div>}
      {parsed&&<div style={palette} className="rounded border bg-[#fffefa] p-2"><Whiteboard items={items} tool="pointer" ink={[]} onInk={()=>{}} className="aspect-[5/3]"/><label className="block text-xs text-[#253e37]">{hasAudio?"Preview using MP3 playback · cues estimated between reviewed timing marks":"Preview narration position (estimated, not audio timestamps)"}<input aria-label="Preview narration position" type="range" min={0} max={1} step={0.005} value={hasAudio?Math.min(1,seconds/duration):position} onChange={e=>{const p=Number(e.target.value);if(hasAudio&&audio.current){audio.current.currentTime=p*duration;setSeconds(p*duration);}else setPosition(p);}} className="block w-full"/></label></div>}
      <details><summary className="cursor-pointer text-sm">Edit drawing actions / narration cues</summary><textarea aria-label="Drawing actions JSON" className="mt-2 w-full rounded border bg-background p-2 font-mono text-xs" rows={12} disabled={busy} value={json} onChange={e=>{setJson(e.target.value);setValidated(false);}}/></details>
      <div className="flex gap-2"><Button variant="outline" disabled={busy||!parsed} onClick={()=>void run("validate")}>Validate draft</Button><Button disabled={busy||!parsed||!validated} onClick={()=>void run("approve")}>{mode==="complete"?"Approve staged lesson":"Approve visual revision"}</Button></div>
    </>}
  </div>;
}
