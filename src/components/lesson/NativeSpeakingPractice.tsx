import { useState, useEffect, useRef } from "react";
import { Phone, PhoneOff } from "lucide-react";
import { usePopupLiveVoice } from "@/hooks/use-popup-live-voice";
import { notifySpeakingAllowanceChanged } from "@/lib/grade11SpeakingAllowance";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import type { PopupCloudContext } from "@/lib/popup-cloud-transport";
export function NativeSpeakingPractice({ grade, unit, title, exercise }: {grade:10|11|12; unit:number; title:string; exercise?:string}) {
  const voice = usePopupLiveVoice();
  const [backup,setBackup] = useState(false);
  const [started,setStarted] = useState(false);
  const [seconds,setSeconds] = useState(240);
  const [left,setLeft] = useState<number|null>(null);
  const [limit,setLimit] = useState<number|null>(null);
  const [ended,setEnded] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const running = started && voice.state !== "idle";
  async function refresh() {
    const {data} = grade === 10 ? await supabase.rpc("speaking_unit_status" as never,{p_unit:unit} as never) : await supabase.rpc("grade11_speaking_status",{p_unit:unit});
    const status = data as unknown as {used?:number;limit?:number;unlimited?:boolean}|null;
    if (status && typeof status.used==="number" && typeof status.limit==="number") {setLeft(status.unlimited ? -1 : Math.max(0,status.limit-status.used));setLimit(status.limit);}
  }
  useEffect(()=>{void refresh();},[unit,grade]);
  useEffect(()=>{setSeconds(voice.sessionSeconds);},[voice.sessionSeconds]);
  useEffect(() => {if (!running) return;const timer=setInterval(()=>setSeconds(s=>Math.max(0,s-1)),1000);return()=>clearInterval(timer);},[running]);
  useEffect(()=>{if(seconds===0 && started) stop();},[seconds,started]);
  useEffect(()=>{if(voice.error){setStarted(false);notifySpeakingAllowanceChanged();void refresh();}},[voice.error]);
  useEffect(()=>{list.current?.scrollTo({top:list.current.scrollHeight});},[voice.history]);
  function start(){setEnded(false);setSeconds(240);setStarted(true);const context:PopupCloudContext={grade,lesson:title,section:"Speaking",speaking:{unit,exercise,backup}};void voice.start(context);}
  function stop(){voice.stop();setStarted(false);setEnded(true);notifySpeakingAllowanceChanged();void refresh();}
  const phase=voice.speaking?"speaking":voice.awaitingReply||voice.state==="connecting"?"thinking":running?"listening":"idle";
  const caption=phase==="listening"?voice.usage.inputTranscript:voice.usage.outputTranscript;
  return <section aria-label={`Grade ${grade} AI speaking practice`} className="relative overflow-hidden rounded-3xl border border-border/60 bg-gradient-to-b from-card to-muted/40 shadow-sm">
    {grade!==10&&<div className="border-b border-border bg-muted/40 px-5 py-3 text-xs">တစ်နေ့ Unit ၂ ခု · Unit တစ်ခုလျှင် ၂ ကြိမ်</div>}
    <div className="flex items-center justify-between px-5 pt-4 text-xs"><span className="flex items-center gap-2 font-semibold text-foreground"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-sm">🦉</span>Saya Owl<span className="font-normal text-muted-foreground">· Grade {grade} · Unit {unit}</span></span>{running&&<span className="flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary"/>Live</span>}</div>
    {running&&<p role="timer" className="px-5 pt-2 text-xs font-semibold text-primary">ကျန်ချိန် {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")}</p>}
    {voice.error&&<p role="alert" className="px-5 pt-3 text-sm text-destructive">{voice.error}</p>}
    <div className="flex flex-col items-center px-5 pb-4 pt-6">
      <div className={cn("voice-wave",`voice-wave--${phase}`)} aria-hidden>{Array.from({length:7}).map((_,i)=><span key={i}/>)}</div>
      <p className="mt-3 min-h-[1.25rem] text-sm text-muted-foreground">{phase==="idle"?"English speaking partner":phase==="thinking"?"🤔 စဉ်းစားနေပါတယ်…":phase==="speaking"?"🔊 Saya Owl ပြောနေပါတယ်…":"👂 နားထောင်နေပါတယ်… အင်္ဂလိပ်လို ပြောပါ"}</p>
      <p className="mt-4 max-w-md text-center text-xs text-muted-foreground">🎭 {title}</p>
      {running&&<div role="region" aria-label="Live AI conversation captions" className="mt-5 h-36 w-full max-w-lg overflow-y-auto text-center [scrollbar-width:thin]"><p className={cn("text-lg font-medium leading-snug text-foreground",phase==="listening"&&"italic text-muted-foreground")}>{caption||(phase==="listening"?"🎤 ပြောပါ…":"")}</p></div>}
      {voice.history.length>0&&<details className="mt-3 w-full max-w-lg text-sm"><summary className="cursor-pointer text-center text-xs text-muted-foreground">📝 စကားပြော မှတ်တမ်း</summary><div ref={list} className="mt-2 max-h-64 space-y-2 overflow-y-auto">{voice.history.map((t,i)=><div key={i} className={cn("flex",t.role==="student"?"justify-end":"justify-start")}><div className={cn("max-w-[85%] rounded-2xl px-3 py-2",t.role==="student"?"bg-primary text-primary-foreground":"bg-muted text-foreground")}>{t.text}</div></div>)}</div></details>}
      {running&&phase==="listening"&&<details className="mt-3 w-full max-w-lg text-sm"><summary className="cursor-pointer text-center text-xs text-muted-foreground">💡 ဘာပြောရမလဲ မသိရင် နှိပ်ပါ</summary><p className="mt-2 rounded-xl bg-muted px-3 py-2">Could you repeat the question, please? / Could you give me an example?</p></details>}
    </div>
    {ended&&<div className="m-4 rounded-2xl border border-border/60 bg-background p-4 text-sm"><p className="font-bold">📋 စကားပြော မှတ်တမ်း</p><p>Conversation ended. Review your transcript. You can ask Saya Owl for spoken feedback before ending your next call.</p></div>}
    <div className="flex items-center justify-center gap-4 px-5 pb-6">{running?<button type="button" onClick={stop} aria-label="ရပ်မည်" className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive text-destructive-foreground"><PhoneOff className="h-5 w-5"/></button>:<div className="flex flex-col items-center gap-2"><button type="button" onClick={start} disabled={left===0} className="flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-md disabled:opacity-40"><Phone className="h-4 w-4"/>{ended?"အသစ် ပြန်စမည်":"စကားပြော စတင်မည်"}</button>{left!==null&&left>=0&&<p className="text-xs text-muted-foreground">ဒီ Unit မှာ ယနေ့ စကားပြောခွင့် {left}/{limit??left} ကြိမ် ကျန်ပါတယ်</p>}<label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={backup} onChange={e=>setBackup(e.target.checked)}/>Use backup Live model</label></div>}</div>
  </section>;
}
