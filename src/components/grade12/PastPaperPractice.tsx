import {useState,useRef} from "react";
import {useServerFn} from "@tanstack/react-start";
import {Button} from "@/components/ui/button";
import {PaperExpressionBox,PaperPassages,PaperDialogueLine} from "@/components/PaperDialogue";
import {isDialogue} from "@/lib/past-papers/dialogue";
import {checkPastPaperPracticeAnswer} from "@/lib/past-papers/student.functions";
import type {studentPaper} from "@/lib/past-papers/publication";
type Paper=ReturnType<typeof studentPaper>&{revision:number};
type Result={status:"correct"|"not_matched"|"self_review";acceptedAnswers:string[];explanation:string|null;markingCriteria:string|null};
type Attempt={answer:string;result?:Result};
export function PastPaperPractice({paper,id,initialSection,onExit}:{paper:Paper;id:string;initialSection:string|null;onExit:()=>void}){
 const check=useServerFn(checkPastPaperPracticeAnswer);
 const all=paper.sections.flatMap((s,si)=>s.questions.map((q,qi)=>({s,q,key:JSON.stringify([s.key,q.number]),si,qi})));
 const initial=all.filter(x=>!initialSection||x.s.key===initialSection).map(x=>x.key);
 const [queue,setQueue]=useState(initial),[index,setIndex]=useState(0),[attempts,setAttempts]=useState<Record<string,Attempt>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(""),[summary,setSummary]=useState(false);
 const lock=useRef(false);
 const items=queue.map(key=>all.find(x=>x.key===key)!).filter(Boolean);
 const current=items[index];const attempt=current?attempts[current.key]:undefined;
 const completed=items.filter(x=>attempts[x.key]?.result).length;
 const correct=items.filter(x=>attempts[x.key]?.result?.status==="correct").length;
 const unmatched=items.filter(x=>attempts[x.key]?.result?.status==="not_matched");
 const review=items.filter(x=>attempts[x.key]?.result?.status==="self_review").length;
 function changeAnswer(answer:string){if(!current||lock.current)return;setAttempts(old=>({...old,[current.key]:{answer}}));setError("");}
 async function submit(){if(!current||!attempt?.answer.trim()||lock.current||attempt.result)return;lock.current=true;setBusy(true);setError("");const key=current.key,answer=attempt.answer;try{const result=await check({data:{id,revision:paper.revision,sectionKey:current.s.key,number:current.q.number,answer}});setAttempts(old=>({...old,[key]:{answer,result}}));}catch(e){setError(e instanceof Error?e.message:"Could not check answer.");}finally{lock.current=false;setBusy(false);}}
 function move(i:number){if(lock.current)return;setError("");setIndex(i);}
 function restart(keys:string[]){setQueue(keys);setAttempts({});setIndex(0);setSummary(false);setError("");}
 if(!current)return <p>No practice questions available.</p>;
 return <div className="space-y-4 rounded-xl border p-3 sm:p-5">
 <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Self Practice · {paper.year} · {paper.region}</h3><Button variant="outline" size="sm" disabled={busy} onClick={onExit}>Back to paper</Button></div>
 <div className="flex items-center justify-between text-sm"><span>{completed} / {items.length} checked</span><span>{correct} matched</span></div><progress className="w-full h-2 accent-primary" value={completed} max={items.length}/>
 {summary?<div className="space-y-3"><h4 className="text-lg font-semibold">Practice summary</h4><div className="grid grid-cols-2 gap-2 text-sm">{[["Matched",correct],["Needs comparison",unmatched.length],["Self review",review],["Not attempted",items.length-completed]].map(([label,n])=><div key={label} className="rounded-lg border p-3">{label}<p className="text-xl font-semibold">{n}</p></div>)}</div>{unmatched.length>0&&<div className="space-y-2"><h5 className="font-medium">Review these questions</h5>{unmatched.map(x=><button type="button" key={x.key} className="w-full rounded border p-2 text-left text-sm" onClick={()=>{setIndex(items.indexOf(x));setSummary(false);}}>{x.s.key} · {x.q.number}. {x.q.text}</button>)}</div>}<div className="flex flex-wrap gap-2"><Button disabled={!unmatched.length} onClick={()=>restart(unmatched.map(x=>x.key))}>Retry unmatched answers</Button><Button variant="outline" onClick={()=>restart(initial)}>Restart practice</Button><Button variant="outline" onClick={()=>setSummary(false)}>Return to questions</Button></div></div>:<>
 <label className="block text-sm">Jump to question<select className="mt-1 block w-full rounded-lg border bg-background p-2" disabled={busy} value={index} onChange={e=>move(Number(e.target.value))}>{items.map((x,i)=><option key={x.key} value={i}>{x.s.key} · {x.q.number} {attempts[x.key]?.result?"✓":""}</option>)}</select></label>
 <div className="rounded-xl border p-3 space-y-2"><p className="font-medium">{current.s.key} · Question {current.q.number}</p><p className="whitespace-pre-wrap text-sm text-muted-foreground">{current.s.instructions}</p><PaperExpressionBox section={current.s}/><PaperPassages section={current.s}/>{isDialogue(current.s)&&<details><summary className="cursor-pointer text-sm font-medium">Full dialogue</summary>{current.s.questions.map(q=><PaperDialogueLine key={q.number} text={q.text}/>)}</details>}{isDialogue(current.s)?<PaperDialogueLine text={current.q.text}/>:<p className="whitespace-pre-wrap font-medium">{current.q.text}</p>}{current.q.marks!==null&&<p className="text-xs text-muted-foreground">{current.q.marks} marks</p>}</div>
 {current.s.expressions?.length? <div className="space-y-2"><p className="text-sm font-medium">Choose an expression (or type your answer)</p><div className="grid gap-2 sm:grid-cols-2">{current.s.expressions.map((v,i)=><button type="button" key={i} disabled={busy||!!attempt?.result} onClick={()=>changeAnswer(v)} className={"rounded-lg border p-3 text-left text-sm "+(attempt?.answer===v?"border-primary bg-primary/10":"bg-card")}>{v}</button>)}</div></div>:null}
 <label className="block text-sm font-medium">Your answer<textarea className="mt-2 block w-full rounded-lg border bg-background p-3" rows={4} maxLength={20000} disabled={busy||!!attempt?.result} value={attempt?.answer??""} onChange={e=>changeAnswer(e.target.value)} placeholder="Type your answer here"/></label>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 {!attempt?.result?<Button className="w-full" disabled={busy||!attempt?.answer.trim()} onClick={()=>void submit()}>{busy?"Checking…":"Check answer"}</Button>:<div className="space-y-3 rounded-xl border p-3"><p role="status" className="font-semibold">{attempt.result.status==="correct"?"Correct — matches a reviewed answer":attempt.result.status==="not_matched"?"Not an exact match — compare with reviewed answers":"Self review — no automatic grade"}</p>{attempt.result.acceptedAnswers.length>0&&<div><p className="text-sm font-medium">Reviewed answer / sample</p><div className="whitespace-pre-wrap text-sm">{attempt.result.acceptedAnswers.join("\n\n")}</div></div>}{attempt.result.explanation&&<div><p className="text-sm font-medium">Explanation</p><p className="whitespace-pre-wrap text-sm" lang="my">{attempt.result.explanation}</p></div>}{attempt.result.markingCriteria&&<div><p className="text-sm font-medium">Marking criteria</p><p className="whitespace-pre-wrap text-sm">{attempt.result.markingCriteria}</p></div>}<Button size="sm" variant="outline" onClick={()=>changeAnswer("")}>Try again</Button></div>}
 <div className="flex flex-wrap justify-between gap-2"><Button variant="outline" disabled={busy||index===0} onClick={()=>move(index-1)}>Previous</Button><Button variant="outline" disabled={busy} onClick={()=>setSummary(true)}>Summary</Button><Button disabled={busy} onClick={()=>index===items.length-1?setSummary(true):move(index+1)}>{index===items.length-1?"Finish":"Next"}</Button></div>
 </>}
 <p className="text-xs text-muted-foreground">Practice progress is kept for this session only. Open-ended answers require self-review; this is not an official exam score.</p>
 </div>;
}
