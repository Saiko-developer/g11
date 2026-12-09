import {useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {Button} from "@/components/ui/button";
import {splitPastPaperExpressions} from "@/lib/past-papers/expression-split.functions";
import {parsePastedExpressions} from "@/lib/past-papers/expression-split";
export function ExpressionSplitEditor({source,instructions,disabled,onApply}:{source:string;instructions:string;disabled:boolean;onApply:(v:string[])=>void}){
 const split=useServerFn(splitPastPaperExpressions);
 const [busy,setBusy]=useState(false),[paste,setPaste]=useState(""),[preview,setPreview]=useState<string[]|null>(null),[error,setError]=useState(""),[provider,setProvider]=useState("");
 const [basis,setBasis]=useState("");
 async function run(){setBusy(true);setError("");setPreview(null);try{const r=await split({data:{source,instructions}});setPreview(r.choices);setBasis(source);setProvider(r.provider+" · "+r.model);}catch(e){setError(e instanceof Error?e.message:"AI split failed.");}finally{setBusy(false);}}
 const locked=disabled||busy;
 return <div className="space-y-3 border-t pt-3">
 <Button type="button" variant="outline" disabled={locked||!source.trim()} onClick={()=>void run()}>{busy?"Splitting with AI…":"AI split expressions"}</Button>
 <details><summary className="cursor-pointer text-sm">Paste all expressions</summary><textarea aria-label="Paste one expression per line" className="mt-2 w-full rounded border bg-background p-2 text-sm" rows={6} disabled={locked} value={paste} onChange={e=>setPaste(e.target.value)} placeholder="One expression per line"/><Button type="button" variant="outline" disabled={locked||!paste.trim()} onClick={()=>{try{setPreview(parsePastedExpressions(paste));setBasis(source);setProvider("Manual paste");setError("");}catch{setError("Enter 2–50 nonblank expressions, one per line.");}}}>Preview pasted expressions</Button></details>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 {preview&&<div className="space-y-2 rounded-lg border bg-card p-3"><p className="text-sm font-semibold">Review {preview.length} suggested expressions</p><p className="text-xs text-muted-foreground">{provider} · Compare boundaries and OCR text with the original PDF.</p><div className="grid gap-2 sm:grid-cols-2">{preview.map((v,i)=><textarea key={i} aria-label={"Suggested expression "+(i+1)} disabled={locked} className="w-full rounded border bg-background p-2 text-sm" rows={2} value={v} onChange={e=>setPreview(old=>old?.map((x,j)=>i===j?e.target.value:x)??null)}/>)}</div><div className="flex flex-wrap gap-2"><Button type="button" disabled={locked||basis!==source||preview.some(v=>!v.trim())} onClick={()=>{onApply(preview.map(v=>v.trim()));setPreview(null);}}>Apply reviewed expressions</Button><Button type="button" variant="outline" disabled={locked} onClick={()=>setPreview(null)}>Cancel</Button></div></div>}
 </div>;
}
