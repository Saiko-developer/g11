import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { timingRows, type DirectorTiming } from "@/lib/classroom/chalk-engine/director-timing";
import type { DirectorDraft } from "@/lib/classroom/chalk-engine/lesson-director";
import type { ReviewedCue } from "@/lib/classroom/chalk-timeline";

export function DirectorTimingEditor({draft,duration,seconds,peaks,legacy,onSeek,onChange,disabled}:{
  draft:DirectorDraft;duration:number;seconds:number;peaks:number[];legacy:readonly ReviewedCue[];
  onSeek:(s:number)=>void;onChange:(timing:DirectorTiming|undefined)=>void;disabled:boolean;
}){
  const rows=timingRows(draft.pages,draft.narration,duration,draft.timing,legacy);
  const [selected,setSelected]=useState("");
  const [undo,setUndo]=useState<(DirectorTiming|undefined)[]>([]);
  const drag=useRef(false);
  const row=rows.find(r=>r.anchor===selected)??rows[0];
  const markerDrag=useRef<{anchor:string;x:number;moving:boolean}|null>(null);
  function save(at:number,remember=true,row=rows.find(r=>r.anchor===selected)??rows[0]){
    if(!row||disabled||!Number.isFinite(at))return;
    const index=rows.findIndex(r=>r.anchor===row.anchor);
    const marks=draft.timing?.marks??[];
    const prev=marks.filter(m=>rows.findIndex(r=>r.anchor===m.anchor)<index).at(-1);
    const next=marks.find(m=>rows.findIndex(r=>r.anchor===m.anchor)>index);
    const low=row.fraction===0?0:(prev?.startSeconds??0)+.01;
    const high=row.fraction===0?0:(next?.startSeconds??duration)-.01;
    if(high<low)return;
    const value=Math.round(Math.max(low,Math.min(high,at))*100)/100;
    const updated=[...marks.filter(m=>m.anchor!==row.anchor),{anchor:row.anchor,startSeconds:value}].sort((a,b)=>rows.findIndex(r=>r.anchor===a.anchor)-rows.findIndex(r=>r.anchor===b.anchor));
    if(remember)setUndo(u=>[...u.slice(-29),draft.timing]);
    onChange({duration,marks:updated});
  }
  if(!rows.length)return <p className="text-xs">This board has no timed drawing cues.</p>;
  return <section aria-label="Visual timing editor" className="space-y-3 rounded-lg border p-3">
    <h4 className="font-semibold">Visual timing editor</h4>
    <p className="text-xs text-muted-foreground">Select a teaching cue, listen, then set its time. Unmarked cues remain estimated. Only approved timing changes reach the classroom.</p>
    <div className="relative h-24 rounded bg-muted touch-none" aria-label={peaks.length?"MP3 waveform":"Playback timeline"} onPointerDown={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();onSeek((e.clientX-r.left)/r.width*duration);}}}>
      {peaks.length>0&&<svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${peaks.length} 100`} preserveAspectRatio="none" aria-hidden="true">{peaks.map((v,i)=><rect key={i} x={i} y={50-v*47} width=".65" height={Math.max(1,v*94)} fill="currentColor" opacity=".45"/>)}</svg>}
      {rows.map((r,i)=><button key={r.anchor} type="button" aria-label={`Cue ${i+1}: ${r.label}`} title={r.label} disabled={disabled} onPointerDown={e=>{setSelected(r.anchor);markerDrag.current={anchor:r.anchor,x:e.clientX,moving:false};e.currentTarget.setPointerCapture?.(e.pointerId);}} onPointerMove={e=>{const d=markerDrag.current;if(!d||d.anchor!==r.anchor)return;if(!d.moving&&Math.abs(e.clientX-d.x)<3)return;const rect=e.currentTarget.parentElement?.getBoundingClientRect();if(!rect?.width)return;save((e.clientX-rect.left)/rect.width*duration,!d.moving,r);d.moving=true;}} onPointerUp={()=>{if(markerDrag.current&&!markerDrag.current.moving)onSeek(r.seconds);markerDrag.current=null;}} onPointerCancel={()=>{markerDrag.current=null;}} onClick={e=>{if(e.detail===0){setSelected(r.anchor);onSeek(r.seconds);}}} className={`absolute top-0 h-full w-3 cursor-ew-resize touch-none -translate-x-1/2 border-l-2 ${r.anchor===row.anchor?"border-primary z-10":"border-muted-foreground/60"}`} style={{left:`${r.seconds/duration*100}%`}} />)}
      <div className="pointer-events-none absolute top-0 h-full border-l-2 border-orange-500" style={{left:`${seconds/duration*100}%`}}/>
    </div>
    {!peaks.length&&<p className="text-xs text-muted-foreground">Waveform unavailable or decoding; the timeline and precise time controls still work.</p>}
    <label className="block text-sm">Teaching cue<select className="mt-1 block w-full rounded border bg-background p-2" value={row.anchor} onChange={e=>{setSelected(e.target.value);const r=rows.find(r=>r.anchor===e.target.value);if(r)onSeek(r.seconds);}}>{rows.map((r,i)=><option value={r.anchor} key={r.anchor}>{i+1}. {r.label.slice(0,65)} · {r.seconds.toFixed(2)}s {r.reviewed?"✓":"~"}</option>)}</select></label>
    <p className="break-words text-xs text-muted-foreground">{row.anchor}</p>
    <label className="block text-sm">Cue time (seconds)<input disabled={disabled} aria-label="Adjust cue timing" className="block w-full" type="range" min={0} max={duration} step=".01" value={row.seconds} onPointerDown={()=>{drag.current=true;setUndo(u=>[...u.slice(-29),draft.timing]);}} onPointerUp={()=>{drag.current=false;}} onPointerCancel={()=>{drag.current=false;}} onChange={e=>save(Number(e.target.value),!drag.current)}/></label>
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" type="button" variant="outline" disabled={disabled} onClick={()=>save(row.seconds-.5)}>−0.5s</Button>
      <Button size="sm" type="button" variant="outline" disabled={disabled} onClick={()=>save(row.seconds-.1)}>−0.1s</Button>
      <input aria-label="Cue seconds" type="number" step=".01" min={0} max={duration} disabled={disabled} value={Number(row.seconds.toFixed(2))} onChange={e=>save(Number(e.target.value))} className="w-24 rounded border bg-background p-1"/>
      <Button size="sm" type="button" variant="outline" disabled={disabled} onClick={()=>save(row.seconds+.1)}>+0.1s</Button>
      <Button size="sm" type="button" variant="outline" disabled={disabled} onClick={()=>save(row.seconds+.5)}>+0.5s</Button>
      <Button size="sm" type="button" disabled={disabled} onClick={()=>save(seconds)}>Set cue here ({seconds.toFixed(2)}s)</Button>
      <Button size="sm" type="button" variant="outline" onClick={()=>onSeek(row.seconds)}>Preview cue</Button>
      <Button size="sm" type="button" variant="outline" disabled={disabled||!undo.length} onClick={()=>{onChange(undo.at(-1));setUndo(u=>u.slice(0,-1));}}>Undo</Button>
      <Button size="sm" type="button" variant="outline" disabled={disabled||!draft.timing} onClick={()=>{setUndo(u=>[...u.slice(-29),draft.timing]);onChange(undefined);}}>Reset timing</Button>
    </div>
  </section>;
}
