import { useState, useEffect } from "react";
import { usePopupLiveVoice } from "@/hooks/use-popup-live-voice";
import { notifySpeakingAllowanceChanged } from "@/lib/grade11SpeakingAllowance";
import type { PopupCloudContext } from "@/lib/popup-cloud-transport";
export function NativeSpeakingPractice({ grade, unit, title, exercise }: {grade:10|11|12; unit:number; title:string; exercise?:string}) {
  const voice = usePopupLiveVoice();
  const [backup,setBackup] = useState(false);
  const [started,setStarted] = useState(false);
  const [seconds,setSeconds] = useState(240);
  const running = started && voice.state !== "idle";
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setSeconds(s => Math.max(0,s-1)),1000);
    return () => clearInterval(timer);
  },[running]);
  useEffect(() => { if (seconds === 0) voice.stop(); },[seconds]);
  useEffect(() => { if (voice.error) { setStarted(false); notifySpeakingAllowanceChanged(); } },[voice.error]);
  function start() {
    setSeconds(240); setStarted(true);
    const context: PopupCloudContext = {grade,lesson:title,section:"Speaking",speaking:{unit,exercise,backup}};
    void voice.start(context);
  }
  function stop() { voice.stop(); setStarted(false); notifySpeakingAllowanceChanged(); }
  return <section className="rounded-2xl border bg-card p-4 space-y-4" aria-label={`Grade ${grade} AI speaking practice`}>
    <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Saya Owl · Live English Speaking</h3><span className="text-xs text-muted-foreground">{backup ? "Gemini 3.1 Live" : "Gemini 3.8 Live"}</span></div>
    <p className="text-sm">{title}</p>
    <p className="text-sm text-muted-foreground">English လို စကားပြောလေ့ကျင့်ပါ။ အသံဖြင့် တိုက်ရိုက် ပြန်ဖြေပါမည်။ Start နှိပ်ပြီး English လို နှုတ်ဆက်ပါ။</p>
    <div role="status" className="rounded-xl bg-muted p-3 text-sm">{voice.error || (voice.state === "connecting" ? "Connecting…" : voice.speaking ? "Saya Owl is speaking…" : voice.awaitingReply ? "Thinking…" : running ? "Listening… Speak English." : "Ready to practise")}</div>
    {running && <p className="text-sm tabular-nums">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")} remaining (maximum)</p>}
    {voice.usage.inputTranscript && <div className="rounded-lg border p-3 text-sm"><b>You</b><p>{voice.usage.inputTranscript}</p></div>}
    {voice.usage.outputTranscript && <div className="rounded-lg border p-3 text-sm"><b>Saya Owl</b><p>{voice.usage.outputTranscript}</p></div>}
    {!running && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={backup} onChange={e=>setBackup(e.target.checked)}/>Use backup Live model</label>}
    {running ? <button type="button" className="rounded-xl bg-destructive px-4 py-2 text-destructive-foreground" onClick={stop}>End speaking</button> : <button type="button" className="rounded-xl bg-primary px-4 py-2 text-primary-foreground" onClick={start}>Start speaking</button>}
    <p className="text-xs text-muted-foreground">Ask Saya Owl for English feedback before ending. If the Live model is unavailable, stop and try the backup. No separate TTS or transcription API.</p>
  </section>;
}
