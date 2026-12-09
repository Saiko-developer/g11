import {useState} from "react";
import {Button} from "@/components/ui/button";
import type {PastPaperImport} from "@/lib/past-papers/import-schema";
import type {PublicationIssue} from "@/lib/past-papers/publication";
export function PublicationReadiness({paper,issues,dirty,saved,onJump}:{paper:PastPaperImport;issues:PublicationIssue[];dirty:boolean;saved:boolean;onJump:(issue:PublicationIssue)=>void}){
 const [expanded,setExpanded]=useState(true);
 const [filter,setFilter]=useState<"all"|PublicationIssue["kind"]>("all");
 const rows=issues.filter(i=>filter==="all"||i.kind===filter);
 return <section className="rounded-xl border p-4 space-y-3" aria-label="Publication readiness">
 <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Publication readiness</h3><Button size="sm" variant="outline" onClick={()=>{setExpanded(true);setFilter("all");}}>Check publication readiness</Button></div>
 <p role="status" className={issues.length?"text-sm text-destructive":"text-sm text-primary"}>{issues.length?issues.length+" blocking issues":"No detected content blockers"}</p>
 <p className="text-xs text-muted-foreground">Checks update as you edit. Compare missing or unreadable text with the original PDF. Do not invent missing text. {!saved||dirty?"Save changes before publishing. ":""}Manual source, answer and permission confirmations are still required.</p>
 {issues.length>0&&<><div className="flex flex-wrap gap-2">{(["all","source","answer","review","paper"] as const).map(k=><Button key={k} size="sm" variant={filter===k?"default":"outline"} onClick={()=>{setFilter(k);setExpanded(true);}}>{k==="all"?"All":k==="source"?"Source text":k==="answer"?"Missing answers":k==="review"?"Review pending":"Paper"} ({k==="all"?issues.length:issues.filter(i=>i.kind===k).length})</Button>)}</div>
 <button type="button" className="text-sm underline" onClick={()=>setExpanded(v=>!v)}>{expanded?"Hide details":"Show details"}</button>
 {expanded&&<div className="max-h-96 overflow-y-auto space-y-2">{rows.map((i,j)=><div key={j} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2"><div className="min-w-0"><p className="text-xs font-medium">{i.sectionIndex===undefined?"Paper metadata":"Section "+paper.sections[i.sectionIndex].key}</p><p className="text-sm">{i.message}</p></div><Button size="sm" variant="outline" onClick={()=>onJump(i)}>{i.questionIndex!==undefined?"Go to question":i.sectionIndex!==undefined?"Go to section":"Edit JSON"}</Button></div>)}</div>}</>}
 </section>;
}
