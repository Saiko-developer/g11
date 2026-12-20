import { directorReviews } from "@/lib/classroom/chalk-engine/director-timing";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { MousePointer2, PenLine, Highlighter, Eraser, Undo2, Trash2, ChevronLeft, ChevronRight } from "lucide-react";
import { Whiteboard, describe, type Tool, type InkStroke } from "@/lib/classroom/chalk-engine/whiteboard";
import { lessonPages, followupElements, type FollowupBoard } from "@/lib/classroom/chalk-engine/lesson";
import { visualTimeline, visibleAt, cueClock } from "@/lib/classroom/chalk-timeline";
import { useAuth } from "@/components/AuthGate";
import { generatedPagesSchema, type GeneratedPages } from "@/lib/classroom/chalk-engine/validated";
import type { ChalkAttempt } from "@/lib/classroom/chalk-engine/generate.server";
import { spokenStepAt } from "@/lib/classroom/types";
import type { ReadingLesson } from "@/lib/classroom/types";
import type { Grade12BoardSupport } from "@/lib/classroom/grade12-board";
import { isTeachingLabPilot, labParagraphPages, planTeachingLab } from "@/lib/classroom/chalk-engine/lab-planner";
const palette = { "--wb-ink":"#253e37", "--wb-blue":"#235fa4", "--wb-red":"#ad3d44", "--wb-green":"#1c7857", "--wb-orange":"#b56b1c", "--wb-purple":"#70449c", "--wb-pen":"#1c7857", "--wb-marker":"#f2c945", "--wb-hover":"#13806b18" } as CSSProperties;

export function ChalkDrawingBoard({ lesson, cursor, narration, elapsed, duration, manual, onAsk, onPause, onPreviewAudio, onEndPreview, followup, boardSupport, labEnabled, onLabToggle, playing }: {
  lesson: ReadingLesson; cursor: number; narration: string; elapsed: number; duration: number; manual?: boolean;
  onAsk?: (text: string)=>void; onPause?:()=>void; onPreviewAudio?:()=>boolean; onEndPreview?:()=>void; followup?: FollowupBoard | null; boardSupport?:Grade12BoardSupport; labEnabled?:boolean; onLabToggle?:()=>void; playing?:boolean;
}) {
  const {access}=useAuth();
  const [generated,setGenerated]=useState<GeneratedPages|null>(null);
  const [draft,setDraft]=useState(false);
  const [working,setWorking]=useState(false);
  const [error,setError]=useState("");
  const [attempts,setAttempts]=useState<ChalkAttempt[]>([]);
  const requestRef=useRef<AbortController|null>(null);
  useEffect(()=>()=>requestRef.current?.abort(),[]);
  const admin=access?.is_admin===true && access.status==="active" && lesson.grade===12 && lesson.id.endsWith("-board");
  const [portrait,setPortrait]=useState(false);
  useEffect(()=>{
    const query=window.matchMedia?.("(max-width: 767px) and (orientation: portrait)");
    if(!query)return;
    const sync=()=>setPortrait(query.matches);sync();
    query.addEventListener?.("change",sync);return()=>query.removeEventListener?.("change",sync);
  },[]);
  const legacyPages = useMemo(()=>lessonPages(generated?{...lesson,chalkPages:{...lesson.chalkPages,[cursor]:generated}}:lesson,cursor,narration,portrait), [lesson,cursor,narration,generated,portrait]);
  const labAvailable=admin && isTeachingLabPilot(lesson) && Boolean(onLabToggle);
  const labPlan=useMemo(()=>labAvailable&&labEnabled&&!generated&&!lesson.directorApproved?.includes(cursor) ? planTeachingLab(lesson,cursor,narration,boardSupport):null,[labAvailable,labEnabled,generated,lesson,cursor,narration,boardSupport]);
  const [paragraphView,setParagraphView]=useState(false);
  const paragraphPages=useMemo(()=>labPlan?.paragraph?labParagraphPages(labPlan.paragraph):[],[labPlan]);
  const paragraphActive=paragraphView&&paragraphPages.length>0&&!followup;
  const pages=paragraphActive?paragraphPages:labPlan?.pages??legacyPages;
  const customTiming=generated||labPlan||paragraphActive||followup?undefined:lesson.directorTiming?.[cursor];
  const legacyReviews=lesson.readingBoards?.[cursor];
  const reviews=useMemo(()=>directorReviews(customTiming,duration,legacyReviews),[customTiming,duration,legacyReviews]);
  const exact=!!customTiming?.marks.length&&reviews===customTiming.marks;
  const clock=useMemo(()=>cueClock(narration,duration,reviews),[narration,duration,reviews]);
  const pageStart=(p:typeof pages[number])=>p.startSeconds??(p.anchor?Math.max(0,(clock(p.anchor)??p.start*duration)-(exact?0:0.15)):p.start*duration);
  const current = pages.reduce((n,p,i)=> (p.startSeconds!==undefined || duration>0) && pageStart(p)<=elapsed ? i:n,0);
  const [selected,setSelected] = useState<number|null>(null);
  useEffect(()=>{if(playing&&labEnabled){setParagraphView(false);setSelected(null);}},[playing,labEnabled]);
  const page = Math.min(selected ?? current,pages.length-1);
  const generate=async(action:"generate"|"approve")=>{
    if(!admin||working)return;
    onPause?.();setParagraphView(false);setWorking(true);setError("");if(action==="generate")setAttempts([]);
    const controller=new AbortController();requestRef.current=controller;
    try{
      const clip=spokenStepAt(lesson,cursor).segment.id;
      const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(narration));
      const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
      const res=await fetch(`/api/teaching-script?mode=chalk-scene&unit=${lesson.unit}&skill=${lesson.section??"reading"}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,clip,hash,...(action==="approve"?{pages:generated}:{})}),signal:controller.signal});
      const data=await res.json();
      if(action==="generate"&&Array.isArray(data.attempts))setAttempts(data.attempts);
      if(!res.ok)throw Error(data.error??"Drawing unavailable");
      setGenerated(generatedPagesSchema.parse(data.pages));setDraft(action==="generate");setSelected(action==="generate"?0:null);if(action==="approve")onEndPreview?.();
    }catch(e){if(!controller.signal.aborted)setError((e instanceof Error?e.message:"Drawing unavailable")+(labPlan?" Local visual plan remains available.":""));}
    finally{if(!controller.signal.aborted)setWorking(false);}
  };
  const [tool,setTool] = useState<Tool>("pointer");
  const [inkByPage,setInkByPage] = useState<Record<string,InkStroke[]>>({});
  const [history,setHistory] = useState<Record<string,InkStroke[][]>>({});
  const key = followup ? "followup" : `${paragraphActive?"paragraph":labPlan?"lab":"approved"}:${page}:${pages[page].viewBox??"standard"}`;
  const ink = inkByPage[key] ?? [];
  const changeInk=(value:InkStroke[])=>{setHistory(h=>({...h,[key]:[...(h[key]??[]),ink].slice(-30)}));setInkByPage(h=>({...h,[key]:value}));};
  const eraseAt=(point:[number,number])=>{
    const within=(stroke:InkStroke)=>stroke.points.some(([x,y],i)=>{
      const prev=stroke.points[Math.max(0,i-1)],dx=x-prev[0],dy=y-prev[1];
      const t=Math.max(0,Math.min(1,((point[0]-prev[0])*dx+(point[1]-prev[1])*dy)/(dx*dx+dy*dy||1)));
      return Math.hypot(point[0]-(prev[0]+t*dx),point[1]-(prev[1]+t*dy))<20;
    });
    const next=ink.filter(s=>!within(s));if(next.length!==ink.length)changeInk(next);
  };
  const undo=()=>{const h=history[key]??[];if(!h.length)return;setInkByPage(v=>({...v,[key]:h[h.length-1]}));setHistory(v=>({...v,[key]:h.slice(0,-1)}));};
  const elements=useMemo(()=>followup?followupElements(followup):pages[page].elements,[followup,pages,page]);
  const timeline=useMemo(()=>visualTimeline(elements.map(el=>({el,anchors:[el.cue]})),narration,duration,reviews,exact),[elements,narration,duration,reviews,exact]);
  const entries=visibleAt(timeline,followup||paragraphActive||(manual&&!draft&&!labPlan)||selected!==null||pages[page].startSeconds!==undefined?Number.MAX_SAFE_INTEGER:elapsed).filter(x=>x.visible).map(x=>({el:x.item.el,progress:x.progress}));
  return <section aria-label="Classroom whiteboard" style={palette} className="flex h-full min-h-0 flex-col px-2 sm:px-4">
    {labAvailable&&!followup&&<div data-visual-toolbar className="flex shrink-0 flex-wrap items-center gap-2 px-1 py-1 text-xs">
      <button type="button" aria-pressed={!!labEnabled} disabled={working||draft} onClick={()=>{onPause?.();setSelected(null);setParagraphView(false);onLabToggle?.();}} className="rounded-md border border-[#a9c7b9] px-2 py-1">{labEnabled?"Teaching Lab pilot · on":"Try Teaching Lab pilot"}</button>
      {labEnabled&&<span role="status" className="text-[#557268]">{labPlan?("Local "+(labPlan.mode==="guided"?"guided":"teaching")+" plan · estimated intra-clip cues"+(duration>0?"":" · audio duration pending")) :lesson.directorApproved?.includes(cursor)?"Approved director plan":"No safe visual match · existing board retained"}</span>}
      {labEnabled&&paragraphPages.length>0&&<><button type="button" aria-pressed={paragraphActive} onClick={()=>{onPause?.();setParagraphView(true);setSelected(0);}} className="rounded-md border px-2 py-1">Paragraph reference</button><button type="button" onClick={()=>{setParagraphView(false);setSelected(null);}} className="rounded-md border px-2 py-1">Phrase by phrase · sync</button></>}
    </div>}
    {admin&&!followup&&<div data-visual-toolbar className="flex flex-wrap gap-2 items-center py-2 text-xs"><button type="button" disabled={working} onClick={()=>void generate("generate")} className="rounded border border-[#a9c7b9] px-2 py-1">{working?"Working…":labEnabled&&labPlan?"Enhance with AI (optional)":"Generate AI drawing"}</button>{draft&&<><button type="button" disabled={working} onClick={()=>void generate("approve")} className="rounded bg-[#176a58] text-white px-2 py-1">Approve drawing</button><button type="button" disabled={working} onClick={()=>{onEndPreview?.();setGenerated(null);setDraft(false);setSelected(null);}}>Discard preview</button><span>Admin preview · not published</span><button type="button" disabled={working} onClick={()=>{if(onPreviewAudio?.()){setSelected(null);setTool("pointer");setError("");}else setError("Return to this clip to preview its recording.");}}>Preview with lesson audio</button></>}{error&&<span role="alert">{error}</span>}</div>}
    {admin&&!followup&&attempts.length>0&&<details data-visual-toolbar className="shrink-0 text-xs px-1 pb-1 text-[#557268]">
      <summary className="cursor-pointer">{attempts.find(a=>a.outcome==="success")? "Drawing generated · "+attempts.find(a=>a.outcome==="success")!.provider : "AI generation diagnostics"} ({attempts.length})</summary>
      <ul className="max-h-32 overflow-y-auto py-1 space-y-1">
        {attempts.map((a,i)=><li key={i} className="break-words"><strong>{a.provider} · {a.model}</strong>{a.actualModel&&a.actualModel!==a.model? " → "+a.actualModel:""} — {a.outcome==="success"?"Success":a.outcome==="skipped"?"Skipped":"Failed"} · {a.reason}{a.statusCode?" (HTTP "+a.statusCode+")":""}{a.durationMs>0?" · "+(a.durationMs/1000).toFixed(1)+"s":""}</li>)}
      </ul>
    </details>}
    <div data-visual-toolbar className="flex shrink-0 flex-wrap items-center justify-end gap-0.5 py-1 text-xs">
      {([{id:"pointer",label:"Ask about drawing",Icon:MousePointer2},{id:"pen",label:"Pen",Icon:PenLine},{id:"highlighter",label:"Highlighter",Icon:Highlighter},{id:"eraser",label:"Eraser",Icon:Eraser}] as const).map(({id,label,Icon})=><button key={id} type="button" title={label} aria-label={label} aria-pressed={tool===id} className={"rounded-lg p-2 "+(tool===id?"bg-[#dcebe1] text-[#176a58]":"hover:bg-[#e2ebe5]")} onClick={()=>{setTool(id);if(id!=="pointer")onPause?.();}}><Icon size={19}/></button>)}

      <button type="button" title="Undo annotation" aria-label="Undo annotation" disabled={!history[key]?.length} className="rounded-lg p-2 hover:bg-[#e2ebe5] disabled:opacity-30" onClick={undo}><Undo2 size={19}/></button>
      <button type="button" title="Clear annotations" aria-label="Clear annotations" disabled={!ink.length} className="rounded-lg p-2 hover:bg-[#e2ebe5] disabled:opacity-30" onClick={()=>changeInk([])}><Trash2 size={17}/></button>
      {!followup&&pages.length>1&&<div className="flex items-center gap-2 pl-2 text-[#557268]"><button type="button" aria-label="Previous drawing" disabled={!page} onClick={()=>{onPause?.();setSelected(page-1);}}><ChevronLeft size={18}/></button><span>{page+1}/{pages.length}</span><button type="button" aria-label="Next drawing" disabled={page===pages.length-1} onClick={()=>{onPause?.();setSelected(page+1);}}><ChevronRight size={18}/></button>{selected!==null&&<button type="button" onClick={()=>{setParagraphView(false);setSelected(null);}}>Sync to audio</button>}</div>}
    </div>
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg bg-[#fffefa]" style={{backgroundImage:"radial-gradient(#c7d9cc 0.75px,transparent 0.75px)",backgroundSize:"24px 24px"}}>
      <h3 className="absolute left-3 top-2 z-10 max-w-[70%] truncate text-xs font-medium text-[#557268] sm:left-5">{followup?.title??pages[page].title}</h3>
      <div className="flex min-h-0 flex-1 items-center justify-center pt-6"><Whiteboard viewBox={followup?undefined:pages[page].viewBox} items={entries} tool={tool} ink={ink} onInk={s=>changeInk([...ink,s])} onErase={eraseAt} onElementClick={onAsk?el=>onAsk(describe(el)):undefined} /></div>
    </div>
    {onAsk&&followup?.question&&<button type="button" className="mt-1 shrink-0 rounded-md bg-[#dcebe1] px-3 py-1 text-xs text-[#176a58]" onClick={()=>onAsk(followup.question!)}>Answer the question with Saya Owl</button>}
  </section>;
}
