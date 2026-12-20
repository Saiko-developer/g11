import { useState, useEffect, useRef, useMemo, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Whiteboard } from "@/lib/classroom/chalk-engine/whiteboard";
import { directorDraftSchema, type DirectorSkill } from "@/lib/classroom/chalk-engine/lesson-director";
import { cueFraction, cueClock, visualTimeline, visibleAt } from "@/lib/classroom/chalk-timeline";
import { WhiteboardStudio } from "./WhiteboardStudio";
import { StudioBulkDrafts } from "./StudioBulkDrafts";
import { DirectorTimingEditor } from "./DirectorTimingEditor";
import { directorReviews, type DirectorTiming } from "@/lib/classroom/chalk-engine/director-timing";
import type { ReadingTiming } from "@/lib/classroom/reading-cues";
type Clip={id:string;order:number;text:string;narrationHash:string;audioApproved:boolean;audioVersion?:string;readingTiming?:ReadingTiming};
const palette={"--wb-ink":"#253e37","--wb-blue":"#235fa4","--wb-red":"#ad3d44","--wb-green":"#1c7857","--wb-orange":"#b56b1c","--wb-purple":"#70449c"} as CSSProperties;
export function IntelligentLessonDirector({skill,clips,owner="local-admin"}:{skill:DirectorSkill;clips:Clip[];owner?:string}){
  const eligible=clips.filter(c=>c.audioApproved);
  const [id,setId]=useState("");
  const clip=eligible.find(c=>c.id===id)??eligible[0];
  const [mode,setMode]=useState<"whiteboard"|"complete">("whiteboard");
  return <section aria-label="Intelligent Lesson Director" className="space-y-3 rounded-xl border p-3">
    <h3 className="font-semibold">Intelligent Lesson Director · Grade 12 pilot</h3>
    <label className="block text-sm">Approved recording <select className="ml-2 max-w-full rounded border bg-background p-1" value={clip?.id??""} onChange={e=>setId(e.target.value)}>{eligible.length===0&&<option value="">No approved recordings</option>}{eligible.map(c=><option key={c.id} value={c.id}>Clip {c.order} · {c.text.slice(0,45)}</option>)}</select></label>
    <label className="block text-sm">Generation mode <select className="ml-2 rounded border bg-background p-1" value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="whiteboard">Regenerate Whiteboard Only</option><option value="complete">Generate Complete Lesson</option></select></label>
    {clip?<DirectorClipEditor key={JSON.stringify([skill,clip.id,clip.narrationHash,mode])} skill={skill} clip={clip} mode={mode} owner={owner}/>:<p className="text-sm">No exact approved audio available in this view.</p>}
    {mode==="whiteboard"&&<StudioBulkDrafts skill={skill} clips={eligible} owner={owner}/>}
  </section>;
}
function DirectorClipEditor({skill,clip,mode,owner}:{skill:DirectorSkill;clip:Clip;mode:"whiteboard"|"complete";owner:string}){
  const [studioOpen,setStudioOpen]=useState(false);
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
  const [timing,setTiming]=useState<DirectorTiming>();
  const [peaks,setPeaks]=useState<number[]>([]);
  const [audioSrc,setAudioSrc]=useState("");
  const [duration,setDuration]=useState(0);
  const [seconds,setSeconds]=useState(0);
  const [audioError,setAudioError]=useState("");
  const audio=useRef<HTMLAudioElement>(null);
  useEffect(()=>{
    setAudioSrc("");setDuration(0);setSeconds(0);setAudioError("");setPeaks([]);
    if(!loadAudio||mode!=="whiteboard"||!version)return;
    const abort=new AbortController();let objectUrl="";let context:AudioContext|undefined;
    const timeout=setTimeout(()=>{abort.abort();setAudioError("MP3 loading timed out. Retry when ready.");},30000);
    void fetch("/api/audio-manager?version="+encodeURIComponent(version),{signal:abort.signal})
      .then(async response=>{
        if(!response.ok)throw Error("Approved MP3 unavailable");
        const blob=await response.blob();
        if(abort.signal.aborted)return;
        clearTimeout(timeout);objectUrl=URL.createObjectURL(blob);setAudioSrc(objectUrl);
        // Decode once per selected recording; playback remains available without waveform.
        if(typeof AudioContext!=="undefined")try{
          context=new AudioContext();
          const decoded=await context.decodeAudioData(await blob.arrayBuffer());
          if(abort.signal.aborted)return;
          const channel=decoded.getChannelData(0);
          const bins=160,step=Math.max(1,Math.floor(channel.length/bins));
          setPeaks(Array.from({length:bins},(_,i)=>{let peak=0;for(let j=i*step;j<Math.min(channel.length,(i+1)*step);j+=Math.max(1,Math.floor(step/256)))peak=Math.max(peak,Math.abs(channel[j]));return peak;}));
        }catch{/* Timeline still works without Web Audio. */}finally{if(context?.state!=="closed")void context?.close().catch(()=>{});}
      }).catch(e=>{clearTimeout(timeout);if(!abort.signal.aborted)setAudioError(e instanceof Error?e.message:"Audio unavailable");});
    return()=>{clearTimeout(timeout);abort.abort();if(context?.state!=="closed")void context?.close().catch(()=>{});if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[loadAudio,version,mode]);
  useEffect(()=>()=>{request.current?.abort();request.current=null;},[]);
  useEffect(()=>{const player=audio.current;return()=>{player?.pause();};},[audioSrc]);
  const parsed=useMemo(()=>{
    try {const draft=directorDraftSchema.safeParse({narration,pages:JSON.parse(json),...(timing?{timing}:{})});return draft.success?draft.data:null;}catch{return null;}
  },[narration,json,timing]);
  const approvedTiming=clip?.readingTiming?.versionId===version?clip.readingTiming:undefined;
  const legacy=approvedTiming?.approved?approvedTiming.cues.map((cue,i)=>({anchor:cue.anchor,startSeconds:approvedTiming.approved![i]})):[];
  const reviewed=directorReviews(timing,duration,legacy);
  const exact=!!timing?.marks.length&&reviewed===timing.marks;
  const clock=cueClock(narration,duration,reviewed);
  const hasAudio=!!audioSrc&&duration>0;
  const current=parsed?.pages.reduce((p,page,i)=>{
    const start=page.anchor?(hasAudio?clock(page.anchor):cueFraction(narration,page.anchor)):0;
    return start!==null&&start<=(hasAudio?seconds:position)?i:p;
  },0)??0;
  const elements=parsed?.pages[current].elements??[];
  const items=hasAudio?visibleAt(visualTimeline(elements.map(el=>({el,anchors:[el.cue]})),narration,duration,reviewed,exact),seconds).filter(x=>x.visible).map(x=>({el:x.item.el,progress:x.progress})):
    elements.filter(e=>!e.cue||(cueFraction(narration,e.cue)??Infinity)<=position).map(el=>({el,progress:1}));
  const run=async(action:"generate"|"validate"|"approve"|"load"|"start")=>{
    if(!clip||request.current||(action==="validate"||action==="approve")&&!parsed)return;
    const controller=new AbortController();request.current=controller;setBusy(true);setMessage("");if(action==="generate"||action==="load"||action==="start"){setValidated(false);setJson("");setVersion("");setAttempts([]);setLoadAudio(false);setTiming(undefined);}
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error(action==="approve"?"Approval response timed out. Load last approved revision to check whether it saved.":"Request timed out. Try again."));},mode==="complete"&&action==="generate"?100000:30000);});
      const network=async()=>{const response=await fetch("/api/teaching-script?mode=lesson-director&unit=1&skill="+skill,{method:"POST",signal:controller.signal,headers:{"Content-Type":"application/json"},body:JSON.stringify({action,mode,clip:clip.id,hash:clip.narrationHash,...((action==="validate"||action==="approve")?{version,draft:parsed}:{})})});
      const data=await response.json();return {response,data};};
      const {response,data}=await Promise.race([network(),deadline]);
      if(request.current!==controller||controller.signal.aborted)return;
      if(Array.isArray(data.attempts))setAttempts(data.attempts);
      if(!response.ok)throw Error(data.error??"Director request failed");
      if(action==="generate"||action==="load"||action==="start"){const d=directorDraftSchema.parse(data.draft);if(action==="start")setStudioOpen(true);setTiming(d.timing);setNarration(d.narration);setJson(JSON.stringify(d.pages,null,2));setVersion(data.version);setPosition(0);setMessage(data.reviewed?"Loaded the last approved revision. Any edits require fresh validation and approval.":"Draft ready. Review, edit and validate before approval.");}
      else if(action==="validate"){setValidated(true);setMessage("Validation passed. Check the preview and then approve.");}
      else {setValidated(false);audio.current?.pause();setMessage(data.staged?"Approved lesson revision staged. Copy narration to Audio Manager and approve matching new audio separately. Current classroom is unchanged.":"Approved new visual revision. Reload the classroom to see it; audio and progress unchanged.");}
    }catch(e){if(request.current===controller)setMessage(e instanceof Error?e.message:"Director unavailable");}
    finally{clearTimeout(timer);if(request.current===controller){request.current=null;setBusy(false);}}
  };
  return <div className="space-y-3">
    <p className="text-xs text-muted-foreground">{mode==="whiteboard"?"Uses the exact approved narration and the existing MP3. No AI provider needed.":"Joint AI narration and visual cues. New audio and classroom replacement require separate review; no MP3 is generated here."}</p>
    <Button type="button" disabled={busy||!clip} onClick={()=>void run("generate")}>{busy?"Working…":"Generate draft"}</Button>
    <Button type="button" variant="outline" disabled={busy||!clip} onClick={()=>void run("load")}>Load last approved revision</Button>
    {mode==="whiteboard"&&!version&&<Button type="button" variant="outline" disabled={busy} onClick={()=>void run("start")}>Open Whiteboard Studio</Button>}
    {busy&&<Button type="button" variant="outline" onClick={()=>{request.current?.abort();request.current=null;setBusy(false);setMessage("Request cancelled. If approving, load last approved revision to check the outcome.");}}>Cancel</Button>}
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
      {parsed&&hasAudio&&<DirectorTimingEditor draft={parsed} duration={duration} seconds={seconds} peaks={peaks} legacy={legacy} disabled={busy} onSeek={s=>{if(audio.current)audio.current.currentTime=Math.max(0,Math.min(duration,s));setSeconds(s);}} onChange={t=>{setTiming(t);setValidated(false);}}/>}
      {mode==="whiteboard"&&parsed&&<><Button type="button" variant="outline" disabled={busy} onClick={()=>setStudioOpen(v=>!v)}>{studioOpen?"Close visual editor":"Edit Whiteboard"}</Button>
      {studioOpen&&<WhiteboardStudio skill={skill} owner={owner} clip={clip} version={version} draft={parsed} duration={duration} peaks={peaks} legacy={legacy} disabled={busy} onChange={d=>{setJson(JSON.stringify(d.pages,null,2));setTiming(d.timing);setValidated(false);}}/>}</>}
      <details><summary className="cursor-pointer text-sm">Advanced · Edit drawing actions / narration cues</summary><textarea aria-label="Drawing actions JSON" className="mt-2 w-full rounded border bg-background p-2 font-mono text-xs" rows={12} disabled={busy} value={json} onChange={e=>{setJson(e.target.value);setTiming(undefined);setValidated(false);}}/></details>
      <div className="flex gap-2"><Button type="button" variant="outline" disabled={busy||!parsed} onClick={()=>void run("validate")}>Validate draft</Button><Button type="button" disabled={busy||!parsed||!validated} onClick={()=>void run("approve")}>{mode==="complete"?"Approve staged lesson":"Approve visual revision"}</Button></div>
    </>}
  </div>;
}
