import {useMemo} from "react";
import {Button} from "@/components/ui/button";

export type PaperItem={id:string;text:string;options?:string[]};
export function stableChoices(options:string[],seed:string){
 const hash=(v:string)=>{let h=2166136261;for(const c of v){h=Math.imul(h^c.charCodeAt(0),16777619);}return h>>>0;};
 const unique=[...new Set(options)];const sorted=[...unique].sort((a,b)=>hash(seed+"|"+a)-hash(seed+"|"+b)||a.localeCompare(b));
 if(sorted.length>1&&sorted.every((v,i)=>v===unique[i]))sorted.push(sorted.shift()!);
 return sorted;
}
export function ExamExpressionTable({items,choices,context,answers,checked,disabled,onAnswer,onSubmit,seed}:{items:PaperItem[];choices:string[];context?:string;answers:Record<string,string>;checked:Record<string,boolean>;disabled?:boolean;onAnswer:(id:string,value:string)=>void;onSubmit:()=>void;seed:string}){
 const options=useMemo(()=>stableChoices(choices,seed),[JSON.stringify(choices),seed]);
 const next=items.find(q=>!checked[q.id]&&!answers[q.id]?.trim());
 const complete=items.every(q=>checked[q.id]);
 const selected=(v:string)=>items.find(q=>answers[q.id]===v);
 const choose=(v:string)=>{const old=selected(v);if(old){if(!checked[old.id])onAnswer(old.id,"");}else if(next)onAnswer(next.id,v);};
 // Keep the dialogue text and numbered slots in normal flow, but reserve an identical
 // width and height for every answer, whether empty or filled.
 const width=Math.max(12,...options.map(v=>v.length+2));
 const render=(text:string,resolve:(n:number)=>PaperItem|undefined)=>text.split(/(\(\d+\)\s*_{3,})/g).map((part,i)=>{
  const n=/^\((\d+)\)/.exec(part);const q=n?resolve(Number(n[1])):undefined;if(!q)return <span key={i}>{part}</span>;
  return <span key={i} className="inline-flex max-w-full align-middle items-center gap-1 whitespace-nowrap"><span>{n![0]}</span><span title={answers[q.id]||"Unanswered"} className={"inline-flex h-8 max-w-full items-center justify-center overflow-hidden rounded border-b-2 px-1 text-sm font-semibold "+(next?.id===q.id?"border-primary bg-primary/10":"border-border text-primary")} style={{width:width+"ch"}}><span className="truncate">{answers[q.id]||"________"}</span></span></span>;
 });
 const numbered=context?Array.from(context.matchAll(/\((\d+)\)\s*_{3,}/g),m=>Number(m[1])):[];
 const inline=!!context&&numbered.length===items.length&&new Set(numbered).size===items.length;
 return <section className="space-y-4 [overflow-anchor:none]">
  <div role="group" aria-label="Expression choices" className="grid grid-cols-2 overflow-hidden rounded-md border border-border bg-card">{options.map(v=>{const q=selected(v);return <button key={v} type="button" aria-pressed={!!q} disabled={disabled||!!(q&&checked[q.id])||(!q&&!next)} onClick={()=>choose(v)} className={"relative flex min-h-14 items-center justify-between gap-2 border border-border/60 px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-primary "+(q?"bg-muted text-muted-foreground":"hover:bg-primary/5")}><span className={q?"line-through":""}>{v}</span><span aria-hidden="true" className={"grid size-6 shrink-0 place-items-center rounded-full text-xs "+(q?"bg-primary text-primary-foreground":"invisible")}>{q?items.indexOf(q)+1:0}</span></button>;})}</div>
  <p aria-live="polite" className="min-h-6 text-sm text-muted-foreground">{next?"Choose an expression for blank ("+(items.indexOf(next)+1)+").":complete?"Answers checked.":"All blanks filled. Select a used expression to undo."}</p>
  <div className="space-y-3 whitespace-pre-wrap text-sm leading-loose">{inline?render(context!,n=>items[numbered.indexOf(n)]):<>{context&&<p>{context}</p>}{items.map((q,i)=><div key={q.id}><span>{i+1}. {q.text}</span><span className="ml-2 inline-flex h-8 items-center justify-center rounded border-b-2 border-primary px-1 font-semibold text-primary" style={{width:width+"ch",maxWidth:"100%"}}>{answers[q.id]||"________"}</span></div>)}</>}</div>
  {!complete&&<Button disabled={disabled||items.some(q=>!checked[q.id]&&!answers[q.id]?.trim())} onClick={onSubmit}>Submit answers</Button>}
 </section>;
}
export function ExamChoiceRow({options,value,disabled,onChange}:{options:string[];value:string;disabled?:boolean;onChange:(v:string)=>void}){
 return <div role="group" aria-label="Answer choices" className="grid gap-2 sm:grid-cols-3">{options.map((o,i)=><button key={o} type="button" aria-pressed={value===o} disabled={disabled} onClick={()=>onChange(o)} className={"flex min-h-11 items-center gap-2 rounded-md border px-3 py-2 text-left text-sm "+(value===o?"border-primary bg-primary/10":"bg-card hover:bg-muted")}><span className="shrink-0 font-semibold">({String.fromCharCode(65+i)})</span><span>{o}</span></button>)}</div>;
}
