import {ArrowLeft} from "lucide-react";
import {ExamExpressionTable,ExamChoiceRow} from "./ExamPaperControls";
import {ExamWrittenAnswer} from "./ExamWrittenAnswer";
import {getLearning,putLearning} from "@/lib/offline-learning";
import {gradePracticeAnswer} from "@/lib/past-papers/practice";
import {useAuth} from "@/components/AuthGate";
import {recordMistake} from "./MistakeNotebook";
import {questionCategory,parseMultipleChoice} from "@/lib/past-papers/student-ui";
import {useState,useRef,useEffect} from "react";
import {useServerFn} from "@tanstack/react-start";
import {Button} from "@/components/ui/button";
import {PaperExpressionBox,PaperPassages,PaperDialogueLine} from "@/components/PaperDialogue";
import {isDialogue} from "@/lib/past-papers/dialogue";
import {checkPastPaperPracticeAnswer} from "@/lib/past-papers/student.functions";
import type {studentPaper} from "@/lib/past-papers/publication";
type Paper=ReturnType<typeof studentPaper>&{revision:number;practiceKeys?:{sectionKey:string;number:string;acceptedAnswers:string[];explanation:string|null;markingCriteria:string|null}[]};
type Result={status:"correct"|"not_matched"|"self_review";acceptedAnswers:string[];explanation:string|null;markingCriteria:string|null};
type Attempt={answer:string;result?:Result};
export function PastPaperPractice({paper,id,initialSection,category="all",questionKeys,onChecked,onExit,sources,sectionLabel}:{paper:Paper;id:string;initialSection:string|null;category?:string;questionKeys?:string[];onChecked?:(key:string)=>void;onExit:()=>void;sources?:{id:string;paper:Paper}[];sectionLabel?:string}){
 const {account}=useAuth();
 const uid=account?.id;
 const combined=!!sources;
 const sourceList=sources??[{id,paper}];
 const sourceDraft=(sourceId:string,revision:number)=>JSON.stringify(["past-paper",sourceId,revision]);
 const check=useServerFn(checkPastPaperPracticeAnswer);
 const all=sourceList.flatMap(source=>source.paper.sections.flatMap((s,si)=>s.questions.map((q,qi)=>{const originalKey=JSON.stringify([s.key,q.number]);return {s,q,originalKey,key:combined?JSON.stringify([source.id,source.paper.revision,originalKey]):originalKey,source,groupKey:JSON.stringify([source.id,source.paper.revision,s.key]),si,qi};})));
 const initial=all.filter(x=>(!initialSection||x.s.key===initialSection)&&(category==="all"||questionCategory(x.s.key)===category)&&(!questionKeys||questionKeys.includes(x.originalKey))).map(x=>x.key);
 const [queue,setQueue]=useState(initial),[index,setIndex]=useState(0),[attempts,setAttempts]=useState<Record<string,Attempt>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(""),[summary,setSummary]=useState(false);
 const lock=useRef(false);
 const latest=useRef<Record<string,Attempt>>({});
 const sourceIdentity=JSON.stringify(sourceList.map(source=>[source.id,source.paper.revision]));
 const drafts=useRef<Record<string,Record<string,Attempt>>>({});
 const [restored,setRestored]=useState(!uid);
 useEffect(()=>{if(!uid){setRestored(true);return;}let active=true;setRestored(false);
  void Promise.all(sourceList.map(async source=>({source,data:await getLearning<Record<string,Attempt>>(uid,"draft",sourceDraft(source.id,source.paper.revision))}))).then(rows=>{
   if(!active)return;const next:Record<string,Attempt>={};
   for(const {source,data} of rows){drafts.current[sourceDraft(source.id,source.paper.revision)]=data??{};for(const [key,value] of Object.entries(data??{}))next[combined?JSON.stringify([source.id,source.paper.revision,key]):key]=value;}
   latest.current=next;setAttempts(next);setRestored(true);
  }).catch(()=>{if(active)setError("Could not restore saved answers. Reopen this section to retry.");});
  return()=>{active=false;};
 },[uid,sourceIdentity,combined]);
 function persist(key:string,attempt:Attempt){
  const data={...latest.current,[key]:attempt};latest.current=data;setAttempts(data);
  const item=all.find(x=>x.key===key);if(!uid||!item)return;
  const draftKey=sourceDraft(item.source.id,item.source.paper.revision);
  const original={...drafts.current[draftKey],[item.originalKey]:attempt};drafts.current[draftKey]=original;
  void putLearning(uid,"draft",draftKey,original).catch(()=>setError("Unable to save your answers on this device."));
 }
 const [layout,setLayout]=useState<"all"|"single">("single");
 const [choices,setChoices]=useState<Record<string,string>>({});
 const base=queue.map(key=>all.find(x=>x.key===key)!).filter(Boolean);
 const writingGroups=[...new Set(base.filter(x=>["VIII","IX"].includes(questionCategory(x.s.key))).map(x=>x.groupKey))].map(key=>({key,items:base.filter(x=>x.groupKey===key)}));
 const selected=(g:typeof writingGroups[number])=>g.items.find(x=>x.key===choices[g.key])??g.items.find(x=>attempts[x.key]?.result)??g.items.find(x=>attempts[x.key]?.answer.trim())??g.items[0];
 const items=base.filter(x=>{const g=writingGroups.find(g=>g.key===x.groupKey);return !g||selected(g).key===x.key;});
 const groups=items.filter(x=>questionCategory(x.s.key)==="VII"&&x.s.expressions?.length).reduce<(typeof items)[]>((out,x)=>{const g=out.find(g=>g[0].groupKey===x.groupKey);if(g)g.push(x);else out.push([x]);return out;},[]);
 const currentGroup=groups.find(g=>g.length>1&&g.some(x=>x.key===items[index]?.key));
 const visibleItems=layout==="single"?(currentGroup?[currentGroup[0]]:[items[index]]):items.filter(x=>!groups.some(g=>g.length>1&&g.slice(1).includes(x)));
 const current=items[index];const answered=items.filter(x=>attempts[x.key]?.answer.trim()).length;
 const completed=items.filter(x=>attempts[x.key]?.result).length;
 const correct=items.filter(x=>attempts[x.key]?.result?.status==="correct").length;
 const unmatched=items.filter(x=>attempts[x.key]?.result?.status==="not_matched");
 const review=items.filter(x=>attempts[x.key]?.result?.status==="self_review").length;
 function changeAnswer(key:string,answer:string){if(lock.current)return;persist(key,{answer});setError("");}
 async function submit(keys:string[]){if(lock.current)return;const jobs=items.filter(x=>keys.includes(x.key)&&attempts[x.key]?.answer.trim()&&!attempts[x.key]?.result);if(!jobs.length)return;lock.current=true;setBusy(true);setError("");const failures:string[]=[];try{for(const x of jobs){const answer=attempts[x.key].answer;const {id,paper}=x.source;try{const result= !paper.practiceKeys?.length && navigator.onLine ? await check({data:{id,revision:paper.revision,sectionKey:x.s.key,number:x.q.number,answer}}) : (()=>{const key=paper.practiceKeys?.find(k=>k.sectionKey===x.s.key&&k.number===x.q.number);if(!key)throw Error("This question requires the online answer checker.");return gradePracticeAnswer({...key,text:x.q.text,explanation:key.explanation??undefined,markingCriteria:key.markingCriteria??undefined},answer,x.s.instructions,x.s.key);})();persist(x.key,{answer,result});
 const question=JSON.stringify([x.s.key,x.q.number]);
 const scope="past-paper:"+id+":"+paper.revision;
 if(uid)void putLearning(uid,"attempt",JSON.stringify([12,1,"past-paper",scope,question]),{grade:12,unit:1,skill:"past-paper",scope,question,answer:answer.slice(0,16000),correct:result.status==="correct"},true)
 .catch(()=>setError("Unable to save your checked answer on this device."));onChecked?.(combined?JSON.stringify([id,paper.revision,x.originalKey]):x.key);if(result.status!=="self_review"&&result.acceptedAnswers.length)recordMistake(uid??"",{id:JSON.stringify(["old",id,paper.revision,x.originalKey]),topic:questionCategory(x.s.key),category:questionCategory(x.s.key),text:x.q.text,answer:result.acceptedAnswers[0],alternatives:result.acceptedAnswers.slice(1),hint:result.explanation??"",source:`${paper.year} · ${paper.region}`,instruction:x.s.instructions,context:undefined},answer,result.status==="correct");}catch(e){failures.push(x.s.key+" / "+x.q.number+": "+(e instanceof Error?e.message:"Could not check answer"));}}}finally{lock.current=false;setBusy(false);if(failures.length)setError(failures.join("\n"));}}
 function move(i:number){if(lock.current)return;setError("");setIndex(i);}
 function restart(keys:string[]){for(const key of keys)persist(key,{answer:""});setQueue(keys);setIndex(0);setSummary(false);setError("");}
 if(!restored)return <div className="space-y-2"><p role="status">{error||"Restoring saved answers…"}</p><Button variant="outline" onClick={onExit}>Back</Button></div>;
 if(!current)return <div className="space-y-2"><p>No questions available for this category in this paper.</p><Button variant="outline" onClick={onExit}>Exit practice</Button></div>;
 return <div className="mx-auto w-full min-w-0 max-w-5xl space-y-3">
 <div className="flex flex-wrap items-center justify-between gap-2">{combined?<><Button variant="ghost" size="icon" aria-label="Back to sections" disabled={busy} onClick={onExit}><ArrowLeft className="size-4"/></Button><h3 className="flex-1 font-semibold">{sectionLabel??"Past Questions"}</h3></>:<><h3 className="font-semibold">Self Practice · {paper.year} · {paper.region}</h3><Button variant="outline" size="sm" disabled={busy} onClick={onExit}>Exit practice</Button></>}</div>
 <div className="flex items-center justify-between text-sm"><span>{answered} / {items.length} answered · {completed} checked</span><span>{correct} matched</span></div><div role="progressbar" aria-label="Answered questions" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={answered} className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{width:(answered/items.length*100)+"%"}}/></div>
 {summary?<div className="space-y-3"><h4 className="text-lg font-semibold">Practice summary</h4><div className="grid grid-cols-2 gap-2 text-sm">{[["Matched",correct],["Needs comparison",unmatched.length],["Self review",review],["Not attempted",items.length-completed]].map(([label,n])=><div key={label} className="rounded-lg border p-3">{label}<p className="text-xl font-semibold">{n}</p></div>)}</div>{unmatched.length>0&&<div className="space-y-2"><h5 className="font-medium">Review these questions</h5>{unmatched.map(x=><button type="button" key={x.key} className="w-full rounded border p-2 text-left text-sm" onClick={()=>{setIndex(items.indexOf(x));setLayout("single");setSummary(false);}}>{x.s.key} · {x.q.number}. {x.q.text}</button>)}</div>}<div className="flex flex-wrap gap-2"><Button disabled={!unmatched.length} onClick={()=>restart(unmatched.map(x=>x.key))}>Retry unmatched answers</Button><Button variant="outline" onClick={()=>restart(items.map(x=>x.key))}>Restart practice</Button><Button variant="outline" onClick={()=>setSummary(false)}>Return to questions</Button></div></div>:<>
 {writingGroups.map(g=><fieldset key={g.key} className="space-y-2 rounded-xl border bg-card p-3"><legend className="text-sm font-semibold">{g.items[0].source.paper.year} · {g.items[0].source.paper.region} · Choose one prompt</legend>{g.items.map(x=><label key={x.key} className="flex gap-2 text-sm"><input type="radio" name={g.key} disabled={busy} checked={selected(g).key===x.key} onChange={()=>{setChoices(c=>({...c,[g.key]:x.key}));setIndex(items.findIndex(y=>y.groupKey===g.key));}}/>{x.q.text}</label>)}</fieldset>)}
 <div className="grid grid-cols-2 gap-1 rounded-xl border bg-muted/30 p-1">{(["all","single"] as const).map(v=><button key={v} type="button" disabled={busy} aria-pressed={layout===v} onClick={()=>setLayout(v)} className={"min-h-10 rounded-lg text-sm font-medium "+(layout===v?"bg-primary text-primary-foreground":"")}>{v==="all"?(combined?"All at once":"Answer all"):"One by one"}</button>)}</div>
 {!combined&&layout==="single"&&<label className="block text-sm">Jump to question<select className="mt-1 block w-full rounded-lg border bg-background p-2" disabled={busy} value={index} onChange={e=>move(Number(e.target.value))}>{items.map((x,i)=><option key={x.key} value={i}>{x.s.key} · {x.q.number} {attempts[x.key]?.result?"✓":""}</option>)}</select></label>}
 {visibleItems.map((x,i,visible)=>{const group=groups.find(g=>g.length>1&&g[0]===x);const attempt=attempts[x.key];const mcq=questionCategory(x.s.key)==="II"?parseMultipleChoice(x.q.text):null;const showContext=i===0||visible[i-1].groupKey!==x.groupKey;return <div key={x.key} className="space-y-3">
 {showContext&&<div className="rounded-xl bg-muted/30 p-3">{!combined&&<p className="font-semibold">{x.s.key}</p>}{combined&&group&&<p className="text-xs text-muted-foreground">{x.source.paper.year} · {x.source.paper.region}</p>}<p className="whitespace-pre-wrap text-sm text-muted-foreground">{x.s.instructions}</p>{!group&&<PaperExpressionBox section={x.s}/>}<PaperPassages section={x.s}/>{!group&&isDialogue(x.s)&&<details><summary className="cursor-pointer text-sm">Full dialogue</summary>{x.s.questions.map(q=><PaperDialogueLine key={q.number} text={q.text}/>)}</details>}</div>}
 {group?<div className="rounded-xl border bg-card p-3 sm:p-4 space-y-3"><ExamExpressionTable items={group.map(y=>({id:y.key,text:y.q.text}))} choices={x.s.expressions!} answers={Object.fromEntries(group.map(y=>[y.key,attempts[y.key]?.answer??""]))} checked={Object.fromEntries(group.map(y=>[y.key,!!attempts[y.key]?.result]))} disabled={busy} seed={combined?x.groupKey:id+":"+x.s.key} onAnswer={changeAnswer} onSubmit={()=>void submit(group.map(y=>y.key))}/>{group.every(y=>attempts[y.key]?.result)&&<div className="space-y-1 text-sm">{group.map(y=><p key={y.key}>{y.q.number}. {attempts[y.key]?.result?.status==="correct"?"Matched":(attempts[y.key]?.result?.acceptedAnswers??[]).join(" / ")||"Self review"}</p>)}</div>}</div>:<div className="space-y-2.5 rounded-xl border bg-card p-3 sm:p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold text-primary">Question {combined?items.indexOf(x)+1:x.q.number}{!combined&&x.q.marks!==null?" · "+x.q.marks+" marks":""}</p>{combined&&<span className="text-xs text-muted-foreground">{x.source.paper.year} · {x.source.paper.region}</span>}</div>{isDialogue(x.s)?<PaperDialogueLine text={x.q.text}/>:<p className="whitespace-pre-wrap font-medium">{mcq?.prompt??x.q.text}</p>}
 {mcq?<ExamChoiceRow options={mcq.options.map(o=>o.value)} value={attempt?.answer??""} disabled={busy||!!attempt?.result} onChange={value=>changeAnswer(x.key,value)}/>:<>{!!x.s.expressions?.length&&<div className="grid gap-2 sm:grid-cols-2">{x.s.expressions.map((v,j)=><button type="button" key={j} aria-pressed={attempt?.answer===v} disabled={busy||!!attempt?.result} onClick={()=>changeAnswer(x.key,v)} className={"rounded-lg border p-3 text-left text-sm "+(attempt?.answer===v?"border-primary bg-primary/10":"")}>{v}</button>)}</div>}<ExamWrittenAnswer key={x.key} value={attempt?.answer??""} disabled={busy||!!attempt?.result} onChange={value=>changeAnswer(x.key,value)} rows={["VIII","IX"].includes(questionCategory(x.s.key))?10:["I","IV-A"].includes(questionCategory(x.s.key))?1:3}/></>}
 {attempt?.result?<div className="space-y-2 rounded-lg border p-3 text-sm"><p role="status" className="font-semibold">{attempt.result.status==="correct"?"Correct — matches reviewed answer":attempt.result.status==="not_matched"?"Not an exact match — compare answers":"Self review — no automatic grade"}</p>{attempt.result.acceptedAnswers.length>0&&<p className="whitespace-pre-wrap">Reviewed answer: {attempt.result.acceptedAnswers.join("\n")}</p>}{attempt.result.explanation&&<p className="whitespace-pre-wrap" lang="my">{attempt.result.explanation}</p>}{attempt.result.markingCriteria&&<p className="whitespace-pre-wrap">{attempt.result.markingCriteria}</p>}<Button size="sm" variant="outline" disabled={busy} onClick={()=>changeAnswer(x.key,"")}>Try again</Button></div>:layout==="single"&&<Button className="w-full" disabled={busy||!attempt?.answer.trim()} onClick={()=>void submit([x.key])}>Check answer</Button>}
 </div>}</div>;})}
 {error&&<p role="alert" className="whitespace-pre-wrap text-sm text-destructive">{error}</p>}
 {layout==="all"?<div className="sticky bottom-2 z-10 flex flex-wrap items-stretch gap-2 rounded-xl border bg-card p-2 shadow-sm"><Button className="min-h-10 flex-1" disabled={busy||!items.some(x=>attempts[x.key]?.answer.trim()&&!attempts[x.key]?.result)} onClick={()=>void submit(items.map(x=>x.key))}>{busy?"Checking answers…":"Check my answers"}</Button>{!combined&&<Button variant="outline" className="min-h-10 flex-1 sm:flex-none" disabled={busy} onClick={()=>setSummary(true)}>Practice summary</Button>}{combined&&completed===items.length&&<Button variant="outline" disabled={busy} onClick={()=>setSummary(true)}>Finish</Button>}</div>:<div className="flex flex-wrap justify-between gap-2"><Button variant="outline" disabled={busy||(currentGroup?items.indexOf(currentGroup[0]):index)===0} onClick={()=>move(currentGroup?items.indexOf(currentGroup[0])-1:index-1)}>Previous</Button>{combined?<span className="self-center text-sm text-muted-foreground">{index+1} / {items.length}</span>:<Button variant="outline" disabled={busy} onClick={()=>setSummary(true)}>Summary</Button>}<Button disabled={busy} onClick={()=>{const last=currentGroup?items.indexOf(currentGroup[currentGroup.length-1]):index;last===items.length-1?setSummary(true):move(last+1);}}>{(currentGroup?items.indexOf(currentGroup[currentGroup.length-1]):index)===items.length-1?"Finish":"Next"}</Button></div>}

 </>}
 <p className="text-xs text-muted-foreground">Open-ended answers require self-review. Official scores remain in your exam results.</p>
 </div>;
}
