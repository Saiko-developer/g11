import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Maximize, Minimize, Pause, Play, RotateCcw, ChevronLeft, ChevronRight, Volume2, VolumeX, Sparkles, Settings } from "lucide-react";
import type { useClassroom } from "./useClassroom";

function formatTime(seconds: number) {
  const value = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor(value / 60) % 60;
  const secs = String(value % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
}

// A visual snapshot fades over the live board; the audio engine stays mounted.
function BoardTransition({ cursor, children }: { cursor: number; children: ReactNode }) {
  const current = useRef<HTMLDivElement>(null);
  const previous = useRef<{ cursor: number; children: ReactNode } | null>(null);
  const outgoingRef = useRef<HTMLDivElement>(null);
  const [outgoing, setOutgoing] = useState<ReactNode>(null);
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = { cursor, children };
    if (!last || last.cursor === cursor) return;
    if (!current.current?.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
      setOutgoing(null);
      return;
    }
    setOutgoing(last.children);
  }, [cursor, children]);
  useLayoutEffect(() => {
    if (!outgoing || !outgoingRef.current || !current.current) return;
    const fadeOut = outgoingRef.current.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: "ease-out", fill: "forwards" });
    const fadeIn = current.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease-out" });
    fadeIn.onfinish = () => setOutgoing((value) => value === outgoing ? null : value);
    return () => { fadeIn.cancel(); fadeOut.cancel(); };
  }, [outgoing]);
  return (
    <div className="relative min-w-0">
      <div ref={current} data-saya-classroom-board className="[&_[data-board-chrome]]:hidden [&_article]:!border-0 [&_article]:!rounded-none [&_article]:!shadow-none [&_article]:!min-h-0 [&_article]:!bg-transparent [&_article_.border-t]:!border-t-0 [&_article_.border-b]:!border-b-0 [&_article_.border-l-4]:!border-l-0">{children}</div>
      {outgoing && <div ref={outgoingRef} aria-hidden inert className="pointer-events-none absolute inset-x-0 top-0 bg-emerald-950">{outgoing}</div>}
    </div>
  );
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
  children: ReactNode | ((askAbout: (text: string) => void) => ReactNode);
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
  const [settings, setSettings] = useState(false);
  const media = engine.mediaTime.cursor === engine.progress.cursor ? engine.mediaTime : { elapsed: 0, duration: 0, buffered: 0 };
  const seekable = media.duration > 0 && !engine.loading && canPlay;
  const played = media.duration ? Math.min(100, media.elapsed / media.duration * 100) : 0;
  const buffered = media.duration ? Math.min(100, media.buffered / media.duration * 100) : 0;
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
    if (immersive && engine.playing && !focused.current && !settings) {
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
    if (immersive && engine.playing && !focused.current && !settings)
      timer.current = setTimeout(() => setVisible(false), 3000);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [immersive, engine.playing, engine.progress.cursor, settings]);
  const ask = async (focus?: string) => {
    if (!canAsk) return;
    onAsk(focus);
    await exit();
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
        if (event.key === "Escape" && settings) { event.stopPropagation(); setSettings(false); return; }
        if (event.key === "Escape" && immersive) { void exit(); return; }
        if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.target !== event.currentTarget) return;
        if (event.key.toLowerCase() === "f") { event.preventDefault(); void toggleFullscreen(); }
        if (event.key === " " && canPlay) { event.preventDefault(); togglePlay(); }
      }}
    >
      <header className={`flex shrink-0 items-center justify-between gap-3 px-4 py-3 ${immersive && !visible ? "opacity-0 pointer-events-none" : ""}`} inert={immersive && !visible}>
        <div className="min-w-0">
          <p className="text-xs text-emerald-300">Study with Saya Owl · {subtitle}</p>
          <p className="truncate text-sm font-semibold">{title}</p>
        </div>
        <span className="shrink-0 text-xs tabular-nums text-emerald-200">{engine.progress.cursor - start + 1} / {end - start}</span>
      </header>
      <div className={immersive ? "min-h-0 flex-1 overflow-y-auto overscroll-contain px-[5vw] py-4 sm:py-8" : ""}>
        <div className={immersive ? "flex min-h-full w-full flex-col justify-center [&_article]:!border-0 [&_article]:!rounded-none [&_article]:!shadow-none [&_article]:!min-h-0 [&_article]:!bg-transparent [&_article]:!p-0 [&_article]:w-full [&_article]:max-w-none [&_article]:text-center [&_article_p[lang=en]]:!text-[clamp(1.3rem,3vw,3rem)] [&_article_p[lang=my]]:!text-[clamp(1rem,1.8vw,1.65rem)] [&_article_section[aria-label='Teaching_notes']]:!border-0 [&_article_ul]:text-left [&_article_h2]:!text-lg [&_article_.font-mono]:!text-[clamp(1rem,2vw,1.8rem)]" : ""}>
          <BoardTransition cursor={engine.boardCursor}>{typeof children === "function" ? children((text) => void ask(text)) : children}</BoardTransition>
        </div>
      </div>
      {captions && (
        <div className="max-h-[22vh] shrink-0 overflow-y-auto border-t border-white/10 bg-black/60 px-4 py-3 text-sm leading-loose" aria-label="Current narration transcript">
          <p className="mb-1 text-xs text-emerald-300">CC · ဆရာဇီးကွက် · Current clip transcript</p>
          <p lang="my" className="whitespace-pre-wrap">{transcript}</p>
        </div>
      )}
      <div className={`shrink-0 space-y-1 bg-black/30 px-4 py-2 transition-opacity motion-reduce:transition-none ${immersive && !visible ? "pointer-events-none opacity-0" : "opacity-100"}`}
        aria-label="Classroom playback controls"
        inert={immersive && !visible}
      >
        <div className="group relative flex h-4 items-center">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 h-[3px] bg-white/20 transition-[height] group-hover:h-1">
            <div className="absolute h-full bg-white/25" style={{ width: `${buffered}%` }} />
            <div className="absolute h-full bg-emerald-300" style={{ width: `${played}%` }} />
            <div className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-300 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100" style={{ left: `${played}%` }} />
          </div>
          <input type="range" aria-label="Audio seek" min={0} max={media.duration || 1} step={0.05} value={Math.min(media.elapsed, media.duration)} disabled={!seekable} onChange={(event) => engine.seekAudio(Number(event.target.value))} className="relative z-10 h-4 w-full cursor-pointer opacity-0 disabled:cursor-default" />
        </div>
        <div className="flex flex-wrap items-center gap-1 sm:gap-2">
          <Button type="button" variant="ghost" size="icon" title="Previous" aria-label="Previous clip" disabled={!canNavigate || engine.progress.cursor <= start} onClick={() => engine.move(-1)}><ChevronLeft className="h-5 w-5" /></Button>
          <Button type="button" className="rounded-full" size="icon" title="Play / Pause (Space)" aria-label={playing ? "Pause" : "Play"} disabled={!canPlay} onClick={togglePlay}>{playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}</Button>
          <Button type="button" variant="ghost" size="icon" title="Next" aria-label="Next clip" disabled={!canNavigate || engine.progress.cursor >= end - 1} onClick={() => engine.move(1)}><ChevronRight className="h-5 w-5" /></Button>
          <Button type="button" variant="ghost" size="icon" title="Repeat clip" aria-label="Repeat clip" disabled={!canRepeat} onClick={onRepeat}><RotateCcw className="h-5 w-5" /></Button>
          <Button type="button" variant="ghost" size="icon" aria-label={engine.volume === 0 ? "Unmute" : "Mute"} onClick={() => engine.setVolume(engine.volume === 0 ? 1 : 0)}>{engine.volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}</Button>
          <input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={engine.volume} onChange={(event) => engine.setVolume(Number(event.target.value))} className="w-16 accent-emerald-300 sm:w-24" />
          <span className="whitespace-nowrap text-xs tabular-nums text-emerald-100">{formatTime(media.elapsed)} / {media.duration ? formatTime(media.duration) : "--:--"}</span>
          <div className="flex-1" />
          <Button type="button" variant="ghost" aria-label="Toggle subtitles" aria-pressed={captions} onClick={() => setCaptions((value) => !value)} className={captions ? "bg-white/15" : ""}>CC</Button>
          <div className="relative">
            <Button type="button" variant="ghost" size="icon" aria-label="Playback settings" aria-expanded={settings} onClick={() => setSettings((value) => !value)}><Settings className="h-5 w-5" /></Button>
            {settings && <div className="absolute bottom-full right-0 z-30 mb-2 w-40 rounded-lg border border-white/15 bg-emerald-950 p-2 shadow-xl">
              <p className="px-2 py-1 text-xs text-emerald-200">Playback speed</p>
              {[0.75, 1, 1.25, 1.5].map((rate) => <button type="button" key={rate} aria-pressed={engine.playbackRate === rate} className="flex w-full justify-between rounded px-2 py-2 text-sm hover:bg-white/10" onClick={() => { engine.setPlaybackRate(rate); setSettings(false); }}>{rate === 1 ? "Normal (1x)" : `${rate}x`}{engine.playbackRate === rate && <span aria-hidden>✓</span>}</button>)}
            </div>}
          </div>
          <Button type="button" disabled={!canAsk} className="rounded-full bg-emerald-200 px-4 font-semibold text-emerald-950 hover:bg-emerald-100" onClick={() => void ask()}><Sparkles className="h-4 w-4" />Ask Saya Owl</Button>
          <Button type="button" variant="ghost" size="icon" aria-label={immersive ? "Exit fullscreen" : "Fullscreen"} title={immersive ? "Exit fullscreen (Esc)" : "Fullscreen (F)"} onClick={() => void toggleFullscreen()}>
            {immersive ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
          </Button>
        </div>
      </div>
      {immersive && !visible && <button type="button" className="absolute bottom-2 right-2 rounded-full bg-black/60 px-3 py-2 text-xs" onClick={reveal}>Show controls</button>}
    </div>
  );
}
