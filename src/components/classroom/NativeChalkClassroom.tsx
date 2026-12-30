import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { ChevronLeft, Mic, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClassroomSayaOwl } from "@/components/SayaOwlHome";
import { Whiteboard, boardSummary, describe } from "@/lib/classroom/chalk-engine/whiteboard";
import { followupElements, type FollowupBoard } from "@/lib/classroom/chalk-engine/lesson";
import type { PopupCloudContext } from "@/lib/popup-cloud-transport";
import { lessons, type Lesson } from "../../../prototype/native-chalk/catalog";
import { validate } from "../../../prototype/native-chalk/contract";
import { Player } from "../../../prototype/native-chalk/player";
import { formatTime, segmentAt, visibleAt } from "../../../prototype/native-chalk/timeline";
import type { Clip } from "../../../prototype/native-chalk/schema";

type Section = "grammar" | "writing";
type Published = { clip: Clip; clipId: string };
const palette = {
  "--wb-ink":"#253e37", "--wb-blue":"#235fa4", "--wb-red":"#ad3d44",
  "--wb-green":"#1c7857", "--wb-orange":"#b56b1c", "--wb-purple":"#70449c",
  "--wb-pen":"#1c7857", "--wb-marker":"#f2c945", "--wb-hover":"#13806b18",
} as CSSProperties;

export function supportsNativeChalk(unit: number, section: string): section is Section {
  return unit === 1 && (section === "grammar" || section === "writing");
}

export function nativeClassroomContext(lesson: Lesson, clip: Clip, segment: number, elapsed: number, screen: string, focus?: string): PopupCloudContext {
  const title = `Grade 12 English · Unit 1 · ${lesson.section} · ${lesson.title}`;
  const guidance = lesson.exercise
    ? "Guide the student to reason independently. Do not complete the assigned exercise, reveal its answer, fill the table or write the student's letter. Use a different example."
    : "Explain the textbook example and why the grammar structure works.";
  return {
    grade: 12,
    classroom: true,
    lesson: `${title}\n${guidance}\nSelected textbook source:\n${lesson.source}`.slice(0, 40000),
    section: `${title}\nCurrent segment ${segment + 1}, paused at ${Math.floor(Math.max(0,elapsed))} seconds in this segment. Do not assume later narration has been heard.\n${guidance}\nCurrent visible whiteboard:\n${screen || "No drawing has appeared yet."}\nCurrent segment narration (for reference only):\n${clip.segments[segment]?.narration ?? ""}${focus ? "\nSelected teaching point: " + focus.slice(0,1000) : ""}`.slice(0,16000),
  };
}

/** Student-safe approved replay; generation and publishing remain in the admin lab. */
export function NativeChalkClassroom({ section, onExit }: { section: Section; onExit: () => void }) {
  const options = lessons.filter(l => l.section.toLowerCase() === section);
  const [lessonId, setLessonId] = useState(options[0].id);
  const [attempt, setAttempt] = useState(0);
  const [published, setPublished] = useState<Published | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const lesson = options.find(l => l.id === lessonId)!;
  useEffect(() => {
    const controller = new AbortController();
    setPublished(null); setLoading(true); setError("");
    void (async () => {
      try {
        const response = await fetch("/api/native-chalk?action=published", {
          method: "POST", headers: {"content-type":"application/json"}, signal: controller.signal,
          body: JSON.stringify({id:lessonId}),
        });
        if (!response.ok) throw Error(response.status === 404
          ? "This interactive lesson is waiting for teacher approval."
          : "The interactive lesson is temporarily unavailable. Your regular lesson is still available.");
        const payload = await response.json();
        if (payload.approved !== true || typeof payload.clipId !== "string" || !payload.clipId) throw Error("This lesson is not approved.");
        const clip = validate(payload.clip);
        if (!controller.signal.aborted) setPublished({clip,clipId:payload.clipId});
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Lesson unavailable.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [lessonId, attempt]);

  return <section className="space-y-3 rounded-xl border bg-card p-3 sm:p-4" aria-label="Interactive Saya Owl classroom">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-lg font-semibold">Interactive Saya Owl</h2><p className="text-xs text-muted-foreground">Grade 12 · Unit 1 · {lesson.section}</p></div>
      <Button variant="outline" size="sm" onClick={onExit}><ChevronLeft size={16}/> Regular lesson</Button>
    </div>
    <label className="flex flex-col gap-1 text-sm font-medium">Textbook lesson
      <select className="min-h-10 w-full rounded-lg border bg-background px-3" value={lessonId} onChange={e=>{setPublished(null);setLoading(true);setError("");setLessonId(e.target.value)}}>
        {options.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}
      </select>
    </label>
    {loading && <p role="status" className="p-4 text-sm">Preparing approved lesson…</p>}
    {error && <div role="alert" className="space-y-3 rounded-lg bg-muted p-4 text-sm"><p>{error}</p><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>setAttempt(a=>a+1)}>Retry</Button><Button onClick={onExit}>Study regular lesson</Button></div></div>}
    {published && <PublishedChalkPlayer key={lessonId+":"+published.clipId} lesson={lesson} published={published}/>}
  </section>;
}

function PublishedChalkPlayer({ lesson, published }: { lesson: Lesson; published: Published }) {
  const [player] = useState(()=>new Player());
  const snap = useSyncExternalStore(player.subscribe, player.getSnapshot, player.getSnapshot);
  const [error,setError] = useState("");
  const [request,setRequest] = useState<PopupCloudContext | null>(null);
  const [followup,setFollowup] = useState<FollowupBoard | null>(null);
  const asking = useRef(false), resume = useRef(false);
  useEffect(()=>{
    player.setNoticeHandler(setError);
    player.load(published.clipId,published.clip.segments,true,{publishedLesson:lesson.id,warmup:true});
    return ()=>{ player.destroy(); };
  },[player,published,lesson.id]);
  const board = visibleAt(snap.timeline,snap.boardTime);
  const segment = Math.min(segmentAt(snap.timeline,snap.boardTime), published.clip.segments.length-1);
  const playing = snap.status==="playing" || snap.status==="buffering";
  const openQuestion = (focus?:string) => {
    if(asking.current || !snap.available) return;
    asking.current=true; resume.current=playing;
    player.pause();
    const screen=boardSummary(board.items.filter(item=>item.progress>0));
    setRequest(nativeClassroomContext(lesson,published.clip,segment,Math.max(0,snap.boardTime-(snap.timeline.segStarts[segment]??0)),screen,focus));
  };
  const closeQuestion = () => {
    if(!asking.current)return;
    asking.current=false;setRequest(null);setFollowup(null);
    if(resume.current)player.play();
    resume.current=false;
  };
  const items = followup ? followupElements(followup).map(el=>({el,progress:1,seg:0})) : board.items;
  return <div className="space-y-2">
    <div style={palette} className="overflow-hidden rounded-xl border border-[#d6e2d9] bg-[#f7f8f3] text-[#203c35]">
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
        <p className="font-medium">{followup?.title ?? snap.timeline.chapters.find(c=>c.board===board.board)?.title ?? published.clip.title}</p>
        <span>Gemini Live · {Math.max(0,segment+1)}/{published.clip.segments.length}</span>
      </div>
      <div data-saya-classroom-board aria-label="Interactive classroom whiteboard" className="aspect-[5/3] w-full bg-white">
        <Whiteboard items={items} tool="pointer" ink={[]} onInk={()=>{}} onElementClick={request?undefined:el=>openQuestion(describe(el))}/>
      </div>
      <div className="flex flex-wrap items-center gap-2 p-3">
        <Button size="icon" variant="outline" aria-label={playing?"Pause":"Play"} disabled={!!request || !snap.available} onClick={()=>{setError("");player.toggle()}}>{playing?<Pause size={18}/>:<Play size={18}/>}</Button>
        <Button size="icon" variant="ghost" aria-label="Restart" disabled={!!request || !snap.available} onClick={()=>{setError("");player.scrub(0)}}><RotateCcw size={18}/></Button>
        <input className="min-w-24 flex-1 accent-[#176a58]" type="range" aria-label="Lesson timeline" min={0} max={snap.timeline.total||1} step={0.05} value={snap.time} disabled={!!request || !snap.available} onChange={e=>player.scrub(+e.target.value)}/>
        <span className="text-xs tabular-nums">{formatTime(snap.time)} / {formatTime(snap.timeline.total)}</span>
        <select aria-label="Playback speed" className="rounded border bg-white p-2 text-xs" value={snap.rate} disabled={!!request} onChange={e=>player.setRate(+e.target.value)}>{[0.75,1,1.25,1.5].map(rate=><option key={rate} value={rate}>{rate}×</option>)}</select>
        <Button size="sm" disabled={!!request || !snap.available} onClick={()=>openQuestion()}><Mic size={16}/> Ask Saya Owl</Button>
      </div>
    </div>
    {snap.status==="buffering"&&<p role="status" className="text-sm text-muted-foreground">Loading teacher audio…</p>}
    {error&&<p role="alert" className="rounded-lg bg-muted p-3 text-sm">Teacher audio could not play. Press Play to retry. {error}</p>}
    {snap.status==="ended"&&<p role="status" className="text-sm">Lesson finished. Replay or choose the next textbook lesson.</p>}
    {request&&<ClassroomSayaOwl request={request} onClose={closeQuestion} onDrawing={setFollowup}/>}
  </div>;
}
