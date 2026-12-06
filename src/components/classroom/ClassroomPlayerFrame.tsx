import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Maximize, Minimize, Pause, Play, RotateCcw, ChevronLeft, ChevronRight, Volume2, VolumeX, MessageCircle } from "lucide-react";
import type { useClassroom } from "./useClassroom";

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
  onAsk: () => void;
  children: ReactNode;
};

export function ClassroomPlayerFrame({
  title, subtitle, transcript, engine, start, end, canPlay, canNavigate, canRepeat,
  canAsk, onPlay, onRepeat, onAsk, children,
}: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [visible, setVisible] = useState(true);
  const [captions, setCaptions] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focused = useRef(false);
  const playing = engine.playing || engine.loading;
  const immersive = fullscreen || fallback;
  const togglePlay = () => {
    if (!canPlay) return;
    if (playing) engine.pause();
    else onPlay();
  };
  const reveal = () => {
    setVisible(true);
    if (timer.current) clearTimeout(timer.current);
    if (immersive && engine.playing && !focused.current) {
      timer.current = setTimeout(() => setVisible(false), 3000);
    }
  };
  const exit = async () => {
    setFallback(false);
    if (document.fullscreenElement === frame.current) {
      try { await document.exitFullscreen(); } catch { /* native browser escape remains available */ }
    }
  };
  const toggleFullscreen = async () => {
    if (immersive) { await exit(); return; }
    const node = frame.current;
    if (!node) return;
    if (document.fullscreenElement && document.fullscreenElement !== node) return;
    if (typeof node.requestFullscreen === "function") {
      try { await node.requestFullscreen(); return; } catch { /* mobile/browser fallback */ }
    }
    setFallback(true);
  };
  useEffect(() => {
    const change = () => {
      setFullscreen(document.fullscreenElement === frame.current);
      setVisible(true);
    };
    document.addEventListener("fullscreenchange", change);
    return () => {
      document.removeEventListener("fullscreenchange", change);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  useEffect(() => {
    if (!fallback) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [fallback]);
  useEffect(() => {
    setVisible(true);
    if (immersive && engine.playing && !focused.current)
      timer.current = setTimeout(() => setVisible(false), 3000);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [immersive, engine.playing, engine.progress.cursor]);
  const ask = async () => {
    if (!canAsk) return;
    await exit();
    onAsk();
  };
  return (
    <div
      ref={frame}
      tabIndex={0}
      aria-label="Study with Saya Owl player"
      className={`min-w-0 rounded-2xl bg-emerald-950 text-emerald-50 ${fallback ? "fixed inset-0 z-[100] h-[100dvh] rounded-none" : ""} ${immersive ? "flex h-full flex-col overflow-hidden rounded-none" : "relative overflow-hidden"}`}
      onPointerMove={reveal}
      onPointerDown={reveal}
      onFocusCapture={() => { focused.current = true; reveal(); }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          focused.current = false;
          reveal();
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && immersive) { void exit(); return; }
        if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.target !== event.currentTarget) return;
        if (event.key.toLowerCase() === "f") { event.preventDefault(); void toggleFullscreen(); }
        if (event.key === " " && canPlay) { event.preventDefault(); togglePlay(); }
      }}
    >
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs text-emerald-300">Study with Saya Owl · {subtitle}</p>
          <p className="truncate text-sm font-semibold">{title}</p>
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label={immersive ? "Exit fullscreen" : "Fullscreen"} title={immersive ? "Exit fullscreen (Esc)" : "Fullscreen (F)"} onClick={() => void toggleFullscreen()}>
          {immersive ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
        </Button>
      </header>
      <div className={immersive ? "min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 sm:p-6" : ""}>
        <div className={immersive ? "mx-auto max-w-5xl" : ""}>{children}</div>
      </div>
      {captions && (
        <div className="max-h-[22vh] shrink-0 overflow-y-auto border-t border-white/10 bg-black/60 px-4 py-3 text-sm leading-loose" aria-label="Current narration transcript">
          <p className="mb-1 text-xs text-emerald-300">CC · ဆရာဇီးကွက် · Current clip transcript</p>
          <p lang="my" className="whitespace-pre-wrap">{transcript}</p>
        </div>
      )}
      <div className={`shrink-0 space-y-2 border-t border-white/10 bg-emerald-950 px-3 py-3 transition-opacity motion-reduce:transition-none ${immersive && !visible ? "pointer-events-none opacity-0" : "opacity-100"}`}
        aria-label="Classroom playback controls"
        inert={immersive && !visible}
      >
        <div className="flex items-center gap-3 text-xs text-emerald-200">
          <progress className="h-1.5 min-w-0 flex-1 accent-emerald-300" aria-label="Lesson clip progress" value={Math.max(0, engine.progress.cursor - start + 1)} max={Math.max(1, end - start)} />
          <span>Clip {engine.progress.cursor - start + 1} / {end - start}</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button type="button" variant="ghost" size="icon" title="Previous" aria-label="Previous clip" disabled={!canNavigate || engine.progress.cursor <= start} onClick={() => engine.move(-1)}><ChevronLeft className="h-5 w-5" /></Button>
          <Button type="button" className="rounded-full" size="icon" title="Play / Pause (Space)" aria-label={playing ? "Pause" : "Play"} disabled={!canPlay} onClick={togglePlay}>{playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}</Button>
          <Button type="button" variant="ghost" size="icon" title="Next" aria-label="Next clip" disabled={!canNavigate || engine.progress.cursor >= end - 1} onClick={() => engine.move(1)}><ChevronRight className="h-5 w-5" /></Button>
          <Button type="button" variant="ghost" size="icon" title="Repeat clip" aria-label="Repeat clip" disabled={!canRepeat} onClick={onRepeat}><RotateCcw className="h-5 w-5" /></Button>
          <Button type="button" variant="ghost" size="icon" aria-label={engine.volume === 0 ? "Unmute" : "Mute"} onClick={() => engine.setVolume(engine.volume === 0 ? 1 : 0)}>{engine.volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}</Button>
          <input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={engine.volume} onChange={(event) => engine.setVolume(Number(event.target.value))} className="w-16 accent-emerald-300 sm:w-24" />
          <select aria-label="Playback speed" className="rounded-lg border border-white/20 bg-emerald-900 px-2 py-2 text-sm" value={engine.playbackRate} onChange={(event) => engine.setPlaybackRate(Number(event.target.value))}>
            {[0.75, 1, 1.25, 1.5].map((rate) => <option key={rate} value={rate}>{rate}x</option>)}
          </select>
          <Button type="button" variant="ghost" aria-label="Toggle subtitles" aria-pressed={captions} onClick={() => setCaptions((value) => !value)} className={captions ? "bg-white/15" : ""}>CC</Button>
          <Button type="button" variant="ghost" disabled={!canAsk} onClick={() => void ask()}><MessageCircle className="h-4 w-4" />Ask Saya</Button>
        </div>
      </div>
      {immersive && !visible && <button type="button" className="absolute bottom-2 right-2 rounded-full bg-black/60 px-3 py-2 text-xs" onClick={reveal}>Show controls</button>}
    </div>
  );
}
