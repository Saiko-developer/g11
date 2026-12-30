import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Maximize, Minimize, Pause, Play, RotateCcw, ChevronLeft, ChevronRight, Volume2, VolumeX, Mic, Settings, Captions } from "lucide-react";
import type { useClassroom } from "./useClassroom";
import { narrationCaptions, captionAt } from "@/lib/classroom/narration-captions";

function formatTime(seconds: number) {
  const value = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor(value / 60) % 60;
  const secs = String(value % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
}

type Props = {
  title: string;
  subtitle: string;
  transcript: string;
  engine: ReturnType<typeof useClassroom>;
  start: number;
  end: number;
  canPlay: boolean;
  canNavigate: boolean;
  canRepeat: boolean;
  canAsk: boolean;
  onPlay: () => void;
  onRepeat: () => void;
  onAsk: (focus?: string) => void;
  onLeave?: () => void | Promise<void>;
  onInteractive?: () => void | Promise<void>;
  /** Study-plan checkpoints and completion forms must not be covered by the player. */
  suspendFocus?: boolean;
  status?: ReactNode;
  children: ReactNode | ((askAbout: (text: string) => void) => ReactNode);
};

const control = "inline-flex size-9 sm:size-10 shrink-0 items-center justify-center rounded-full text-[#284d45] hover:bg-[#e2ebe5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-35 disabled:pointer-events-none";

export function ClassroomPlayerFrame({
  title, subtitle, transcript, engine, start, end, canPlay, canNavigate, canRepeat,
  canAsk, onPlay, onRepeat, onAsk, onLeave, onInteractive, suspendFocus = false, status, children,
}: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [settings, setSettings] = useState(false);
  const [switching,setSwitching]=useState(false);
  const switchLock=useRef(false);
  const immersive = focus && !suspendFocus;
  const nativeMedia = engine.mediaTime.cursor === engine.progress.cursor ? engine.mediaTime : null;
  const media = {...(nativeMedia ?? {elapsed:0,buffered:0}),duration:nativeMedia?.duration || engine.approvedDurationAt?.(engine.progress.cursor) || 0};
  const nativeCaption = engine.mediaTime.cursor === engine.boardCursor ? engine.mediaTime : null;
  const captionMedia = {elapsed:nativeCaption?.elapsed ?? engine.boardSeconds,duration:nativeCaption?.duration || engine.approvedDurationAt?.(engine.boardCursor) || 0};
  const chunks = useMemo(() => narrationCaptions(transcript), [transcript]);
  const caption = captionAt(chunks, captionMedia.elapsed, captionMedia.duration);
  const seekable = !!nativeMedia && nativeMedia.duration > 0 && !engine.loading && canPlay;
  const played = media.duration ? Math.min(100, media.elapsed / media.duration * 100) : 0;
  const buffered = media.duration ? Math.min(100, media.buffered / media.duration * 100) : 0;
  const playing = engine.playing || engine.loading;
  const toggle = () => { if (canPlay) { if (playing) engine.pause(); else onPlay(); } };
  const exitNative = async () => {
    if (document.fullscreenElement === frame.current) {
      try { await document.exitFullscreen(); } catch { /* browser Esc still available */ }
    }
  };
  const leave = async () => {
    engine.pause();
    setSettings(false);
    await exitNative();
    setFocus(false);
    if (onLeave) await onLeave();
  };
  const toggleFullscreen = async () => {
    if (fullscreen) { await exitNative(); return; }
    if (!frame.current?.requestFullscreen || document.fullscreenElement) return;
    try { await frame.current.requestFullscreen(); } catch { /* viewport already fills screen */ }
  };
  useEffect(() => {
    const change = () => setFullscreen(document.fullscreenElement === frame.current);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  useEffect(() => {
    if (!immersive) { void exitNative(); return; }
    const previous = document.body.style.overflow;
    const previousGutter=document.documentElement.style.scrollbarGutter;
    const previousHtmlOverflow=document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.scrollbarGutter="auto";
    document.documentElement.style.overflow="hidden";
    // Keep the player in the existing voice context tree, but prevent the hidden
    // workspace from being reachable by keyboard while the classroom is open.
    const changed: HTMLElement[] = [];
    for (let child: HTMLElement | null = frame.current; child?.parentElement && child !== document.body; child = child.parentElement) {
      for (const sibling of Array.from(child.parentElement.children)) {
        if (sibling !== child && sibling instanceof HTMLElement && !sibling.inert && !sibling.matches("[data-saya-classroom-voice]")) {
          sibling.inert = true;
          changed.push(sibling);
        }
      }
    }
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    frame.current?.focus({preventScroll:true});
    return () => {
      document.body.style.overflow = previous;
      document.documentElement.style.scrollbarGutter=previousGutter;
      document.documentElement.style.overflow=previousHtmlOverflow;
      changed.forEach(el => { el.inert = false; });
      if (before?.isConnected) before.focus({preventScroll:true});
    };
  }, [immersive]);
  const ask = async (point?: string) => {
    if (!canAsk) return;
    // Native fullscreen excludes the sibling voice overlay. Leave native mode,
    // not the focused classroom, so the popup and its drawing remain visible.
    await exitNative();
    onAsk(point);
  };
  return (
    <div ref={frame} tabIndex={-1} aria-label="Study with Saya Owl player" data-classroom-focus={immersive ? "true" : "false"}
      className={`saya-focus-player flex min-w-0 flex-col overflow-hidden bg-[#f7f8f3] text-[#203c35] outline-none ${immersive ? "fixed inset-0 z-[70] h-dvh" : "relative min-h-[420px] rounded-xl border border-[#d6e2d9]"}`}
      onKeyDown={event => {
        if (event.key === "Escape" && settings) { event.stopPropagation(); setSettings(false); return; }
        if (event.key === "Escape" && immersive && !fullscreen) { event.stopPropagation(); void leave(); return; }
        if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.target !== event.currentTarget) return;
        if (event.key === " " && canPlay) { event.preventDefault(); toggle(); }
        if (event.key.toLowerCase() === "f") { event.preventDefault(); void toggleFullscreen(); }
      }}>
      <header className="flex h-12 shrink-0 items-center gap-2 px-2 sm:px-4" data-board-chrome>
        {immersive ? <button type="button" aria-label="Back to lessons" title="Back to lessons" className={control} onClick={() => void leave()}><ArrowLeft size={20}/></button>
          : <button type="button" aria-label="Open focused classroom" className={control} onClick={() => setFocus(true)}><Maximize size={18}/></button>}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold sm:text-base">{title}</h1>
          <p className="truncate text-[10px] leading-4 text-[#557268] sm:text-xs">{subtitle}</p>
        </div>
        {onInteractive && <button type="button" className="shrink-0 rounded-lg border border-[#d6e2d9] px-2 py-1.5 text-xs font-semibold" disabled={switching} onClick={async()=>{if(switchLock.current)return;switchLock.current=true;setSwitching(true);try{engine.pause();await exitNative();await onInteractive();}finally{switchLock.current=false;setSwitching(false)}}}>{switching?"Switching…":"Interactive mode"}</button>}
        <span className="shrink-0 text-xs tabular-nums text-[#557268]">{Math.max(1, engine.progress.cursor - start + 1)} / {end - start}</span>
      </header>
      <div className={`flex min-h-0 min-w-0 flex-1 flex-col ${immersive ? "" : "min-h-[240px]"}`} data-saya-classroom-board>
        {typeof children === "function" ? children((point) => void ask(point)) : children}
      </div>
      {status && <div className="shrink-0 px-3 py-1 text-center text-xs" data-board-chrome>{status}</div>}
      {captions && <div aria-label="Current narration subtitle" className="flex min-h-12 shrink-0 items-center justify-center px-4 py-2 text-center text-[clamp(0.8rem,1.6vw,1.05rem)] leading-relaxed text-[#203c35] sm:min-h-14 sm:px-10">
        <p className="max-w-4xl [overflow-wrap:anywhere]">{caption}</p>
      </div>}
      <footer className="shrink-0 px-3 pb-[max(.45rem,env(safe-area-inset-bottom))] sm:px-6" aria-label="Classroom playback controls">
        <div className="relative flex h-4 items-center">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 h-[3px] rounded-full bg-[#dce6df]">
            <div className="absolute h-full rounded-full bg-[#b6cfc1]" style={{width:`${buffered}%`}}/>
            <div className="absolute h-full rounded-full bg-[#13806b]" style={{width:`${played}%`}}/>
            <div className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#13806b]" style={{left:`${played}%`}}/>
          </div>
          <input type="range" aria-label="Audio seek" min={0} max={media.duration || 1} value={Math.min(media.elapsed, media.duration)} step={0.05} disabled={!seekable} onChange={e => engine.seekAudio(Number(e.target.value))} className="relative z-10 h-4 w-full cursor-pointer opacity-0 disabled:cursor-default"/>
        </div>
        <div className="flex min-w-0 items-center gap-0.5 sm:gap-2">
          <button type="button" className={control} aria-label="Previous clip" title="Previous clip" disabled={!canNavigate || engine.progress.cursor<=start} onClick={()=>engine.move(-1)}><ChevronLeft size={20}/></button>
          <button type="button" className={control+" !bg-[#176a58] !text-white hover:!bg-[#125647]"} aria-label={playing?"Pause":"Play"} title="Play / Pause" disabled={!canPlay} onClick={toggle}>{playing?<Pause size={19}/>:<Play size={19}/>}</button>
          <button type="button" className={control} aria-label="Next clip" title="Next clip" disabled={!canNavigate || engine.progress.cursor>=end-1} onClick={()=>engine.move(1)}><ChevronRight size={20}/></button>
          <span className="whitespace-nowrap px-1 text-[10px] tabular-nums text-[#557268] sm:text-xs">{formatTime(media.elapsed)} / {media.duration?formatTime(media.duration):"--:--"}</span>
          <div className="flex-1"/>
          <button type="button" className={control+" hidden sm:inline-flex"} aria-label="Repeat clip" title="Repeat clip" disabled={!canRepeat} onClick={onRepeat}><RotateCcw size={17}/></button>
          <button type="button" className={control+" hidden md:inline-flex"} aria-label={engine.volume===0?"Unmute":"Mute"} onClick={()=>engine.setVolume(engine.volume===0?1:0)}>{engine.volume===0?<VolumeX size={18}/>:<Volume2 size={18}/>}</button>
          <button type="button" className={control+(captions?" bg-[#e0ede5]":"")} aria-label="Toggle subtitles" title="Subtitles" aria-pressed={captions} onClick={()=>setCaptions(v=>!v)}><Captions size={19}/></button>
          <div className="relative">
            <button type="button" className={control} aria-label="Playback settings" title={`Playback speed ${engine.playbackRate}x`} aria-expanded={settings} onClick={()=>setSettings(v=>!v)}><Settings size={19}/></button>
            {settings&&<div className="absolute bottom-full right-0 z-30 mb-2 w-52 rounded-xl border border-[#d6e2d9] bg-white p-2 text-sm shadow-lg">
              <p className="px-2 py-1 text-xs text-[#557268]">Playback speed</p>
              {[0.75,1,1.25,1.5].map(rate=><button type="button" key={rate} aria-pressed={engine.playbackRate===rate} className="flex w-full justify-between rounded px-2 py-2 hover:bg-[#eef4ef]" onClick={()=>{engine.setPlaybackRate(rate);setSettings(false);}}>{rate===1?"Normal":`${rate}x`}{engine.playbackRate===rate&&<span>✓</span>}</button>)}
              <button type="button" className="w-full text-left rounded px-2 py-2 hover:bg-[#eef4ef]" disabled={!canRepeat} onClick={()=>{onRepeat();setSettings(false);}}>Repeat clip</button>
              <label className="flex items-center gap-2 px-2 py-2 text-xs">Volume<input className="w-full accent-[#13806b]" type="range" aria-label="Volume" min={0} max={1} step={0.05} value={engine.volume} onChange={e=>engine.setVolume(Number(e.target.value))}/></label>
              <button type="button" className="w-full rounded px-2 py-2 text-left hover:bg-[#eef4ef]" aria-pressed={engine.manual} onClick={()=>{engine.toggleManual();setSettings(false);}}>Manual mode {engine.manual?"on":"off"}</button>
              {engine.manual&&<button type="button" className="w-full rounded px-2 py-2 text-left hover:bg-[#eef4ef]" disabled={!canNavigate} onClick={()=>{engine.move(1,true);setSettings(false);}}>Mark read and continue</button>}
            </div>}
          </div>
          <button type="button" className={control+" !bg-[#e0ede5] sm:w-auto sm:gap-1.5 sm:px-3"} disabled={!canAsk} aria-label="Ask Saya Owl" title="Ask Saya Owl" onClick={()=>void ask()}><Mic size={18}/><span className="hidden text-xs font-semibold sm:inline">Ask</span></button>
          <button type="button" className={control+" hidden sm:inline-flex"} aria-label={fullscreen?"Exit fullscreen":"Fullscreen"} onClick={()=>void toggleFullscreen()}>{fullscreen?<Minimize size={18}/>:<Maximize size={18}/>}</button>
        </div>
      </footer>
    </div>
  );
}
