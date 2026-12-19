import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { MousePointer2, PenLine, Highlighter, Eraser, Undo2, Trash2, ChevronLeft, ChevronRight } from "lucide-react";
import { Whiteboard, describe, type Tool, type InkStroke } from "@/lib/classroom/chalk-engine/whiteboard";
import { lessonPages, followupElements, type FollowupBoard } from "@/lib/classroom/chalk-engine/lesson";
import { visualTimeline, visibleAt } from "@/lib/classroom/chalk-timeline";
import { useAuth } from "@/components/AuthGate";
import { generatedPagesSchema, type GeneratedPages } from "@/lib/classroom/chalk-engine/validated";
import { spokenStepAt } from "@/lib/classroom/types";
import type { ReadingLesson } from "@/lib/classroom/types";
const palette = { "--wb-ink":"#e8f4e9", "--wb-blue":"#8ed3ff", "--wb-red":"#ff9b9b", "--wb-green":"#a3e7b8", "--wb-orange":"#ffd091", "--wb-purple":"#d1b5ff", "--wb-pen":"#fff0b5", "--wb-marker":"#ffe263", "--wb-hover":"#fff2" } as CSSProperties;

export function ChalkDrawingBoard({ lesson, cursor, narration, elapsed, duration, manual, onAsk, onPause, followup }: {
  lesson: ReadingLesson; cursor: number; narration: string; elapsed: number; duration: number; manual?: boolean;
  onAsk?: (text: string)=>void; onPause?:()=>void; followup?: FollowupBoard | null;
}) {
  const {access}=useAuth();
  const [generated,setGenerated]=useState<GeneratedPages|null>(null);
  const [draft,setDraft]=useState(false);
  const [working,setWorking]=useState(false);
  const [error,setError]=useState("");
  const requestRef=useRef<AbortController|null>(null);
  useEffect(()=>()=>requestRef.current?.abort(),[]);
  const admin=access?.is_admin===true && access.status==="active" && lesson.grade===12 && lesson.id.endsWith("-board");
  const pages = useMemo(()=>lessonPages(generated?{...lesson,chalkPages:{...lesson.chalkPages,[cursor]:generated}}:lesson,cursor,narration), [lesson,cursor,narration,generated]);
  const current = pages.reduce((n,p,i)=> (p.startSeconds!==undefined ? p.startSeconds<=elapsed : duration>0&&p.start<=elapsed/duration) ? i:n,0);
  const [selected,setSelected] = useState<number|null>(null);
  const page = Math.min(selected ?? current,pages.length-1);
  const generate=async(action:"generate"|"approve")=>{
    if(!admin||working)return;
    onPause?.();setWorking(true);setError("");
    const controller=new AbortController();requestRef.current=controller;
    try{
      const clip=spokenStepAt(lesson,cursor).segment.id;
      const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(narration));
      const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
      const res=await fetch(`/api/teaching-script?mode=chalk-scene&unit=${lesson.unit}&skill=${lesson.section??"reading"}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,clip,hash,...(action==="approve"?{pages:generated}:{})}),signal:controller.signal});
      const data=await res.json();
      if(!res.ok)throw Error(data.error??"Drawing unavailable");
      setGenerated(generatedPagesSchema.parse(data.pages));setDraft(action==="generate");setSelected(0);
    }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Drawing unavailable");}
    finally{if(!controller.signal.aborted)setWorking(false);}
  };
  const [tool,setTool] = useState<Tool>("pointer");
  const [inkByPage,setInkByPage] = useState<Record<string,InkStroke[]>>({});
  const [history,setHistory] = useState<Record<string,InkStroke[][]>>({});
  const key = followup ? "followup" : String(page);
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
  const timeline=useMemo(()=>visualTimeline(elements.map(el=>({el,anchors:[el.cue]})),narration,duration),[elements,narration,duration]);
  const entries=visibleAt(timeline,followup||manual||draft||selected!==null||pages[page].startSeconds!==undefined?Number.MAX_SAFE_INTEGER:elapsed).filter(x=>x.visible).map(x=>({el:x.item.el,progress:x.progress}));
  return <section aria-label="Classroom whiteboard" style={palette} className="px-2 pb-2 sm:px-4">
    {admin&&!followup&&<div data-visual-toolbar className="flex flex-wrap gap-2 items-center py-2 text-xs"><button type="button" disabled={working} onClick={()=>void generate("generate")} className="rounded border border-emerald-500/60 px-2 py-1">{working?"Working…":"Generate AI drawing"}</button>{draft&&<><button type="button" disabled={working} onClick={()=>void generate("approve")} className="rounded bg-emerald-700 px-2 py-1">Approve drawing</button><button type="button" disabled={working} onClick={()=>{setGenerated(null);setDraft(false);setSelected(null);}}>Discard preview</button><span>Admin preview · not published</span></>}{error&&<span role="alert">{error}</span>}</div>}
    <div data-visual-toolbar className="flex flex-wrap items-center gap-1 py-2 text-xs">
      {([{id:"pointer",label:"Ask about drawing",Icon:MousePointer2},{id:"pen",label:"Pen",Icon:PenLine},{id:"highlighter",label:"Highlighter",Icon:Highlighter},{id:"eraser",label:"Eraser",Icon:Eraser}] as const).map(({id,label,Icon})=><button key={id} type="button" title={label} aria-label={label} aria-pressed={tool===id} className={"rounded-md p-2 "+(tool===id?"bg-emerald-700":"hover:bg-white/10")} onClick={()=>{setTool(id);if(id!=="pointer")onPause?.();}}><Icon size={19}/></button>)}

      <button type="button" title="Undo annotation" aria-label="Undo annotation" disabled={!history[key]?.length} className="rounded-md p-2 disabled:opacity-30" onClick={undo}><Undo2 size={19}/></button>
      <button type="button" title="Clear annotations" aria-label="Clear annotations" disabled={!ink.length} className="rounded-md p-2 disabled:opacity-30" onClick={()=>changeInk([])}><Trash2 size={17}/></button>
      {!followup&&pages.length>1&&<div className="ml-auto flex items-center gap-2"><button type="button" aria-label="Previous drawing" disabled={!page} onClick={()=>{onPause?.();setSelected(page-1);}}><ChevronLeft size={18}/></button><span>{page+1}/{pages.length}</span><button type="button" aria-label="Next drawing" disabled={page===pages.length-1} onClick={()=>{onPause?.();setSelected(page+1);}}><ChevronRight size={18}/></button>{selected!==null&&<button type="button" onClick={()=>setSelected(null)}>Sync to audio</button>}</div>}
    </div>
    <div className="rounded-xl border border-white/10 bg-[#132e2a] overflow-hidden" style={{backgroundImage:"radial-gradient(#ffffff12 1px,transparent 1px)",backgroundSize:"22px 22px"}}>
      <h3 className="px-4 pt-3 text-sm font-medium text-emerald-200">{followup?.title??pages[page].title}</h3>
      <div className="aspect-[5/3] w-full"><Whiteboard items={entries} tool={tool} ink={ink} onInk={s=>changeInk([...ink,s])} onErase={eraseAt} onElementClick={onAsk?el=>onAsk(describe(el)):undefined} /></div>
    </div>
    {onAsk&&followup?.question&&<button type="button" className="mt-2 rounded-md border border-emerald-400/40 px-3 py-2 text-xs" onClick={()=>onAsk(followup.question!)}>Answer the question with Saya Owl</button>}
  </section>;
}
