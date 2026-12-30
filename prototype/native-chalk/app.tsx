import React,{useEffect,useState,useSyncExternalStore,useRef} from "react";
import {Whiteboard} from "../../src/lib/classroom/chalk-engine/whiteboard";
import {lessons} from "./catalog";
import {Player} from "./player";
import {pilotFetch} from "./request";
import {buildTimeline,visibleAt,formatTime} from "./timeline";
import type {Clip} from "./schema";
import "./style.css";
type ResponseData={clip:Clip;clipId?:string;voiceTicket?:string;cache:string;approved?:boolean;canApprove?:boolean;metrics:Record<string,unknown>};
export function NativeChalkLab(){
 const [player]=useState(()=>new Player());
 const [id,setId]=useState(lessons[0].id),[mode,setMode]=useState("fixture"),[section,setSection]=useState("Grammar");
 const [data,setData]=useState<ResponseData|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[status,setStatus]=useState<string>("Checking providers…");
 const [silent,setSilent]=useState(false);
 const [preparing,setPreparing]=useState(false),[prepared,setPrepared]=useState(0);
 const preparation=useRef(0);
 const [progress,setProgress]=useState("");
 const lessonAbort=useRef<AbortController|null>(null);
 const [preview,setPreview]=useState(0),[animate,setAnimate]=useState(false),[question,setQuestion]=useState(""),[selected,setSelected]=useState(""),[previous,setPrevious]=useState<ResponseData|null>(null);
 const snap=useSyncExternalStore(player.subscribe,player.getSnapshot,player.getSnapshot);
 const generation=useRef(0);
 const [voiceMetrics,setVoiceMetrics]=useState<unknown[]>([]);
 useEffect(()=>{const f=(e:Event)=>setVoiceMetrics(v=>[...v,(e as CustomEvent).detail]);window.addEventListener("saya-chalk-voice",f);return()=>window.removeEventListener("saya-chalk-voice",f)},[]);
 useEffect(()=>{player.setNoticeHandler(setError);fetch("/api/native-chalk?action=status").then(r=>{if(!r.ok)throw Error("Pilot status unavailable");return r.json()}).then(s=>setStatus("AI: "+(s.providers?.join(", ")||"not configured")+" · Gemini Live: "+(s.geminiVoice?"configured":"not configured")+" · Durable cache: "+(s.durableCache?"configured":s.local?"local only":"not configured"))).catch(()=>setStatus("Pilot server unavailable"));return()=>{generation.current++;preparation.current++;lessonAbort.current?.abort();player.destroy()}},[]);
 const visualOnly=mode==="fixture"||silent;
 const tl=data&&mode==="fixture"?buildTimeline(data.clip.segments,[]):snap.timeline;
 const time=visualOnly?preview:snap.time;
 useEffect(()=>{if(!animate||!visualOnly)return;const t=setInterval(()=>setPreview(v=>Math.min(tl.total,v+.05)),50);return()=>clearInterval(t)},[animate,visualOnly,tl.total]);
 useEffect(()=>{if(preview>=tl.total)setAnimate(false)},[preview,tl.total]);
 function reset(){generation.current++;lessonAbort.current?.abort();setProgress("");preparation.current++;setPreparing(false);setPrepared(0);player.pause();setData(null);setPrevious(null);setPreview(0);setSilent(false);setAnimate(false);setError("");setBusy(false);setSelected("");setQuestion("");setVoiceMetrics([])}
 async function load(follow=false){
  const token=++generation.current;lessonAbort.current?.abort();const controller=new AbortController();lessonAbort.current=controller;setProgress("");preparation.current++;setPreparing(false);setPrepared(0);setBusy(true);setError("");player.pause();setAnimate(false);
  try{const r=await pilotFetch(mode==="published"?"published":"lesson",{id,mode,...(follow?{question,clipId:data?.clipId,segment:visualOnly?Math.max(0,tl.segStarts.findLastIndex(t=>t<=time)):snap.seg,object:selected}: {})},()=>token===generation.current,controller.signal,p=>{if(token===generation.current)setProgress(`${p.completed}/${p.total} teaching steps saved · preparing ${p.next??"next step"}…`)});const d=await r.json();if(!r.ok)throw Error(d.error||"Generation failed");if(token!==generation.current)return;
    if(follow)setPrevious(data);else setPrevious(null);setData(d);setPreview(0);setSilent(false);setQuestion("");setSelected("");if(mode!=="fixture")player.load(d.clipId,d.clip.segments,true,{voiceTicket:d.voiceTicket,publishedLesson:mode==="published"?id:undefined,warmup:true});
  }catch(e){if(token===generation.current)setError(String(e instanceof Error?e.message:e))}finally{if(token===generation.current){setBusy(false);setProgress("")}}
 }
 async function prepareAudio(){
  if(!data?.canApprove||busy||preparing)return;
  const token=++preparation.current;
  setPreparing(true);setError("");setPrepared(0);
  try{await player.prepareAll(ready=>{if(token===preparation.current)setPrepared(ready)},()=>token===preparation.current)}
  catch(e){if(token===preparation.current)setError(e instanceof Error?e.message:"Voice preparation failed")}
  finally{if(token===preparation.current)setPreparing(false)}
 }
 async function approve(){
  if(!data?.canApprove||busy)return;
  const token=generation.current;setBusy(true);setError("");
  try{
   const r=await fetch("/api/native-chalk?action=approve",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id,clipId:data.clipId})});
   const d=await r.json();if(!r.ok)throw Error(d.error||"Approval failed");
   if(token===generation.current)setData(current=>current?{...current,approved:true}:current);
  }catch(e){if(token===generation.current)setError(e instanceof Error?e.message:"Approval failed")}
  finally{if(token===generation.current)setBusy(false)}
 }
 const lesson=lessons.find(l=>l.id===id)!;
 const board=visibleAt(tl,visualOnly?time:snap.boardTime);
 return <main className="native-chalk-lab"><header><div><small>SAYA OWL / TEACHING LAB</small><h1>Native Chalk classroom</h1></div><span className="tag">Isolated Grade 12 · Unit 1</span></header>
 <div className="controls"><div className="tabs">{["Grammar","Writing"].map(s=><button className={section===s?"active":""} key={s} onClick={()=>{reset();setSection(s);setId(lessons.find(l=>l.section===s)!.id)}}>{s}</button>)}</div><select aria-label="Lesson" value={id} onChange={e=>{reset();setId(e.target.value)}}>{lessons.filter(l=>l.section===section).map(l=><option value={l.id} key={l.id}>{l.title}</option>)}</select><select aria-label="Generation mode" value={mode} onChange={e=>{reset();setMode(e.target.value)}}><option value="fixture">Offline visual preview</option><option value="live">Live AI lesson</option><option value="published">Approved shared lesson</option></select><button className="primary" disabled={busy} onClick={()=>load()}>{busy?"Generating…":"Start lesson"}</button></div>
 <p className="status">{status}{progress&&<span role="status"> · {progress}</span>}</p>{error&&<p role="alert" className="error">{error}</p>}
 <div className="classroom"><div className="board">{data?<Whiteboard items={board.items} tool="pointer" ink={[]} onInk={()=>{}} onElementClick={e=>setSelected(e.id)}/>:<div className="empty">Choose a textbook lesson to begin.</div>}</div>
 <div className="transport"><button disabled={!data} onClick={()=>{if(visualOnly){if(preview>=tl.total)setPreview(0);setAnimate(!animate)}else {setError("");player.toggle()}}}>{(visualOnly?animate:snap.status==="playing"||snap.status==="buffering")?"Pause":"Play"}</button><button disabled={!data} onClick={()=>visualOnly?(setPreview(0),setAnimate(false)):player.seek(0)}>Restart</button><input aria-label="Timeline" type="range" min={0} max={tl.total||1} step=".05" value={time} disabled={!data} onChange={e=>{if(visualOnly){setAnimate(false);setPreview(+e.target.value)}else player.scrub(+e.target.value)}}/><span>{formatTime(time)} / {formatTime(tl.total)}</span>{mode!=="fixture"&&data&&<button onClick={()=>{if(silent){setAnimate(false);setSilent(false);setError("");player.scrub(preview>=tl.total?0:preview);player.play()}else{player.pause();setPreview(snap.time>=tl.total?0:snap.time);setSilent(true);setAnimate(true)}}}>{silent?"Retry voice":"Play without sound"}</button>}</div></div>
 {data&&<p className="narration">{data.clip.segments[visualOnly?Math.max(0,tl.segStarts.findLastIndex(t=>t<=time)):Math.min(snap.seg,data.clip.segments.length-1)]?.narration}</p>}
 {mode==="fixture"&&<p className="status">Silent fixture · timing estimated; no provider request.</p>}{silent&&mode!=="fixture"&&<p className="status">Generated lesson · silent playback; cue timing estimated until audio is available.</p>}{!visualOnly&&snap.status==="buffering"&&<p className="status">Preparing Gemini Live teacher audio…</p>}
 {mode==="live"&&data?.canApprove&&<div className="follow"><button disabled={busy||preparing} onClick={prepareAudio}>{preparing?`Preparing Gemini audio ${prepared}/${data.clip.segments.length}…`:"Prepare all teacher audio"}</button>{prepared>0&&!preparing&&<span>{prepared}/{data.clip.segments.length} voice segments ready</span>}</div>}
 {mode==="live"&&data?.canApprove&&<div className="follow"><span>{data.approved?"Approved for shared playback":"Draft · review full audio and visuals before approval"}</span>{!data.approved&&<button disabled={busy} onClick={approve}>Approve lesson</button>}</div>}
 {mode==="live"&&data&&<div className="follow"><input value={question} onChange={e=>setQuestion(e.target.value)} placeholder={selected?"Ask about selected drawing…":"Ask Saya Owl about this lesson…"} maxLength={600}/><button disabled={busy||!question.trim()} onClick={()=>load(true)}>Ask</button>{previous&&<button onClick={()=>{preparation.current++;setPreparing(false);setPrepared(0);player.pause();setData(previous);player.load(previous.clipId!,previous.clip.segments,true,{voiceTicket:previous.voiceTicket});setSilent(false);setAnimate(false);setPreview(0);setPrevious(null)}}>Return to lesson</button>}</div>}
 <details><summary>Selected textbook context & diagnostics</summary><pre>{lesson.exercise?lesson.source:JSON.stringify(JSON.parse(lesson.source),null,2)}</pre>{data&&<pre>{JSON.stringify({...data.metrics,cache:data.cache,voiceMetrics},null,2)}</pre>}</details></main>
}
