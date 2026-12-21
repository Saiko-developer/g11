import React,{useEffect,useState,useSyncExternalStore,useRef} from "react";
import {Whiteboard} from "../../src/lib/classroom/chalk-engine/whiteboard";
import {lessons} from "./catalog";
import {Player} from "./player";
import {buildTimeline,visibleAt,formatTime} from "./timeline";
import type {Clip} from "./schema";
import "./style.css";
type ResponseData={clip:Clip;clipId?:string;voiceTicket?:string;cache:string;metrics:Record<string,unknown>};
export function NativeChalkLab(){
 const [player]=useState(()=>new Player());
 const [id,setId]=useState(lessons[0].id),[mode,setMode]=useState("fixture"),[section,setSection]=useState("Grammar");
 const [data,setData]=useState<ResponseData|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[status,setStatus]=useState<string>("Checking providers…");
 const [silent,setSilent]=useState(false);
 const [preview,setPreview]=useState(0),[animate,setAnimate]=useState(false),[question,setQuestion]=useState(""),[selected,setSelected]=useState(""),[previous,setPrevious]=useState<ResponseData|null>(null);
 const snap=useSyncExternalStore(player.subscribe,player.getSnapshot,player.getSnapshot);
 const generation=useRef(0);
 const [voiceMetrics,setVoiceMetrics]=useState<unknown[]>([]);
 useEffect(()=>{const f=(e:Event)=>setVoiceMetrics(v=>[...v,(e as CustomEvent).detail]);window.addEventListener("saya-chalk-voice",f);return()=>window.removeEventListener("saya-chalk-voice",f)},[]);
 useEffect(()=>{player.setNoticeHandler(setError);fetch("/api/native-chalk?action=status").then(r=>{if(!r.ok)throw Error("Pilot status unavailable");return r.json()}).then(s=>setStatus("AI: "+(s.providers?.join(", ")||"not configured")+" · Gemini Live: "+(s.geminiVoice?"configured":"not configured")+" · Vox: "+(s.voxEnabled?"enabled":"disabled"))).catch(()=>setStatus("Pilot server unavailable"));return()=>{generation.current++;player.destroy()}},[]);
 const visualOnly=mode==="fixture"||silent;
 const tl=data&&mode==="fixture"?buildTimeline(data.clip.segments,[]):snap.timeline;
 const time=visualOnly?preview:snap.time;
 useEffect(()=>{if(!animate||!visualOnly)return;const t=setInterval(()=>setPreview(v=>Math.min(tl.total,v+.05)),50);return()=>clearInterval(t)},[animate,visualOnly,tl.total]);
 useEffect(()=>{if(preview>=tl.total)setAnimate(false)},[preview,tl.total]);
 function reset(){generation.current++;player.pause();setData(null);setPrevious(null);setPreview(0);setSilent(false);setAnimate(false);setError("");setBusy(false);setSelected("")}
 async function load(follow=false){
  const token=++generation.current;setBusy(true);setError("");player.pause();setAnimate(false);
  try{const r=await fetch("/api/native-chalk?action=lesson",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id,mode,...(follow?{question,clipId:data?.clipId,segment:visualOnly?Math.max(0,tl.segStarts.findLastIndex(t=>t<=time)):snap.seg,object:selected}: {})})});const d=await r.json();if(!r.ok)throw Error(d.error||"Generation failed");if(token!==generation.current)return;
    if(follow)setPrevious(data);else setPrevious(null);setData(d);setPreview(0);setSilent(false);setQuestion("");setSelected("");if(mode==="live")player.load(d.clipId,d.clip.segments,true,{voiceTicket:d.voiceTicket});
  }catch(e){if(token===generation.current)setError(String(e instanceof Error?e.message:e))}finally{if(token===generation.current)setBusy(false)}
 }
 const lesson=lessons.find(l=>l.id===id)!;
 const board=visibleAt(tl,time);
 return <main className="native-chalk-lab"><header><div><small>SAYA OWL / TEACHING LAB</small><h1>Native Chalk classroom</h1></div><span className="tag">Isolated Grade 12 · Unit 1</span></header>
 <div className="controls"><div className="tabs">{["Grammar","Writing"].map(s=><button className={section===s?"active":""} key={s} onClick={()=>{reset();setSection(s);setId(lessons.find(l=>l.section===s)!.id)}}>{s}</button>)}</div><select aria-label="Lesson" value={id} onChange={e=>{reset();setId(e.target.value)}}>{lessons.filter(l=>l.section===section).map(l=><option value={l.id} key={l.id}>{l.title}</option>)}</select><select aria-label="Generation mode" value={mode} onChange={e=>{reset();setMode(e.target.value)}}><option value="fixture">Offline visual preview</option><option value="live">Live AI lesson</option></select><button className="primary" disabled={busy} onClick={()=>load()}>{busy?"Generating…":"Start lesson"}</button></div>
 <p className="status">{status}</p>{error&&<p role="alert" className="error">{error}</p>}
 <div className="classroom"><div className="board">{data?<Whiteboard items={board.items} tool="pointer" ink={[]} onInk={()=>{}} onElementClick={e=>setSelected(e.id)}/>:<div className="empty">Choose a textbook lesson to begin.</div>}</div>
 <div className="transport"><button disabled={!data} onClick={()=>{if(visualOnly){if(preview>=tl.total)setPreview(0);setAnimate(!animate)}else {setError("");player.toggle()}}}>{(visualOnly?animate:snap.status==="playing"||snap.status==="buffering")?"Pause":"Play"}</button><button disabled={!data} onClick={()=>visualOnly?(setPreview(0),setAnimate(false)):player.seek(0)}>Restart</button><input aria-label="Timeline" type="range" min={0} max={tl.total||1} step=".05" value={time} disabled={!data} onChange={e=>{if(visualOnly){setAnimate(false);setPreview(+e.target.value)}else player.scrub(+e.target.value)}}/><span>{formatTime(time)} / {formatTime(tl.total)}</span>{mode==="live"&&data&&<button onClick={()=>{if(silent){setAnimate(false);setSilent(false);setError("");player.scrub(preview>=tl.total?0:preview);player.play()}else{player.pause();setPreview(snap.time>=tl.total?0:snap.time);setSilent(true);setAnimate(true)}}}>{silent?"Retry voice":"Play without sound"}</button>}</div></div>
 {data&&<p className="narration">{data.clip.segments[visualOnly?Math.max(0,tl.segStarts.findLastIndex(t=>t<=time)):Math.min(snap.seg,data.clip.segments.length-1)]?.narration}</p>}
 {mode==="fixture"&&<p className="status">Silent fixture · timing estimated; no provider request.</p>}{silent&&mode==="live"&&<p className="status">Generated lesson · silent playback; cue timing estimated until audio is available.</p>}{!visualOnly&&snap.status==="buffering"&&<p className="status">Preparing teacher audio (Gemini Live first, VoxCPM2 fallback)…</p>}
 {mode==="live"&&data&&<div className="follow"><input value={question} onChange={e=>setQuestion(e.target.value)} placeholder={selected?"Ask about selected drawing…":"Ask Saya Owl about this lesson…"} maxLength={600}/><button disabled={busy||!question.trim()} onClick={()=>load(true)}>Ask</button>{previous&&<button onClick={()=>{player.pause();setData(previous);player.load(previous.clipId!,previous.clip.segments,true,{voiceTicket:previous.voiceTicket});setSilent(false);setAnimate(false);setPreview(0);setPrevious(null)}}>Return to lesson</button>}</div>}
 <details><summary>Selected textbook context & diagnostics</summary><pre>{lesson.exercise?lesson.source:JSON.stringify(JSON.parse(lesson.source),null,2)}</pre>{data&&<pre>{JSON.stringify({...data.metrics,cache:data.cache,voiceMetrics},null,2)}</pre>}</details></main>
}
