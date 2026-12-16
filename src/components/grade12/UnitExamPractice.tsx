import {PracticeReference} from "@/components/PracticeReference";
import {useState,useRef,type ReactNode} from "react";
import {useAuth} from "@/components/AuthGate";
import {useLearningRecords} from "@/lib/use-learning";
import {prepareTodayExam,todayExamKey,type TodayExamSaved} from "@/lib/today-exam-preparation";
import {unitExamSections,grade12UnitGroups} from "@/lib/unit-exam-practice";
import {combineUnitQuestions,type Candidate,type CombinedQuestion} from "@/lib/combined-unit-practice";
import {practiceCategories,questionCategory,parseMultipleChoice} from "@/lib/past-papers/student-ui";
import {grade12Units} from "@/data/grade12/syllabus";
import {Button} from "@/components/ui/button";
import {ArrowLeft,ChevronRight,Sparkles,Loader2} from "lucide-react";
import {useServerFn} from "@tanstack/react-start";
import {useQuery} from "@tanstack/react-query";
import {listPublishedPastPapers,openPublishedPastPaper} from "@/lib/past-papers/student.functions";
import {learningRead,getLearning,putLearning} from "@/lib/offline-learning";
import {ExamWrittenAnswer} from "./ExamWrittenAnswer";
import {ExamChoiceRow} from "./ExamPaperControls";
import {isAnswerMatch} from "@/lib/answerMatch";
import {studyMatch} from "@/lib/personal-learning-engine";
import type {PracticeSkill} from "@/lib/practice";
import type {StudentPracticeItem} from "@/lib/student-practice-bank";
const label=(id:string)=>practiceCategories.find(c=>c.id===id)?.label??id;
type Draft={answers:Record<string,string>;checked:Record<string,boolean>;index?:number;layout?:string};
type PastAttempt={answer:string;result?:{status:string;acceptedAnswers:string[];explanation:string|null;markingCriteria:string|null}};
export function UnitExamPractice({unit,skill,onBack}: {unit:number;skill:PracticeSkill;onBack:()=>void;renderTextbook:(items:StudentPracticeItem[],id:string,onExit:()=>void)=>ReactNode}){
 const {account,session}=useAuth();const uid=account?.id;const token=session?.access_token??"";
 const [generating,setGenerating]=useState<string|null>(null),[generationError,setGenerationError]=useState(""),[newRecord,setNewRecord]=useState<{id:string;data:TodayExamSaved}|null>(null);const generationLock=useRef(false);
 async function generate(section:string){if(generationLock.current)return;if(!uid||!token){setGenerationError("Sign in to generate practice questions.");return;}if(!navigator.onLine){setGenerationError("Connect to the internet to generate new questions.");return;}generationLock.current=true;setGenerating(section);setGenerationError("");try{const taskId="unit-practice:12:"+unit;const key=todayExamKey(taskId,section);const old=await getLearning<TodayExamSaved>(uid,"draft",key);const data=await prepareTodayExam(uid,token,unit,taskId,section,!!old?.items.length,{appendWithoutCompletion:true});setNewRecord({id:key,data});setActive(section);}catch(e){setGenerationError(e instanceof Error?e.message:"Could not generate questions. Try again.");}finally{generationLock.current=false;setGenerating(null);}}
 const {records,ready,error}=useLearningRecords<unknown>(uid,"draft");
 const related=unitExamSections[skill];
 const groups=grade12UnitGroups(unit,skill).filter(g=>g.section&&related.includes(g.section));
 const draftMap=new Map(records.map(r=>[r.id,r.data]));
 const list=useServerFn(listPublishedPastPapers),load=useServerFn(openPublishedPastPaper);
 const papers=useQuery({queryKey:["unit-past-list",uid],enabled:!!uid&&related.length>0,queryFn:()=>learningRead(uid!,"past-paper-list",()=>list()),networkMode:"always"});
 const details=useQuery({queryKey:["unit-past-details",uid,papers.data?.map(p=>p.id)],enabled:!!uid&&!!papers.data&&related.length>0,queryFn:async()=>{const out=[];for(const p of papers.data??[]){try{out.push({id:p.id,paper:await learningRead(uid!,"past-paper:"+p.id,()=>load({data:p.id}))});}catch(e){if(navigator.onLine)throw e;}}return out;},networkMode:"always",retry:false});
 const title=grade12Units.find(u=>u.number===unit)?.title??"Unit "+unit;
 const matches=(topics:string[])=>topics.some(t=>{const clean=t.trim().toLowerCase();return clean===title.toLowerCase()||new RegExp("^unit\\s*"+unit+"(?:\\s*[:–-].*)?$","i").test(clean)||new RegExp("^grade\\s*12\\s*[:·-]?\\s*unit\\s*"+unit+"(?:\\s*[:–-].*)?$","i").test(clean);});
 const sections=related.map(section=>{
  const candidates:Candidate[]=[];
  for(const g of groups.filter(g=>g.section===section)){
   const key="student-practice:v1:12:"+unit+":"+skill+":group:"+g.id;
   const d=draftMap.get(key) as Draft|undefined;
   for(const item of g.items)candidates.push({item,origin:{kind:"textbook",key,questionId:item.id},answer:d?.answers?.[item.id],checked:d?.checked?.[item.id]});
  }
  for(const row of (newRecord&&!records.some(r=>r.id===newRecord.id&&(r.data as TodayExamSaved|undefined)?.setId===newRecord.data.setId)?[...records.filter(r=>r.id!==newRecord.id),newRecord]:records)){if(!row.id.startsWith("today-exam:v1:"))continue;const d=row.data as TodayExamSaved|undefined;if((d?.units?.length??0)>1||d?.unit!==unit||d.section!==section||!Array.isArray(d.items))continue;
   for(const item of d.items)candidates.push({item:{...item,reviewOnly:item.category==="writing"},origin:{kind:"today",key:row.id,questionId:item.id},answer:d.answers?.[item.id],checked:d.checked?.[item.id]});
  }
  for(const {id,paper} of details.data??[]){const key=JSON.stringify(["past-paper",id,paper.revision]);const d=draftMap.get(key) as Record<string,PastAttempt>|undefined;
   for(const s of paper.sections){if(questionCategory(s.key)!==section)continue;
    for(const q of s.questions){if(!matches(q.topics))continue;const k=paper.practiceKeys?.find(k=>k.sectionKey===s.key&&k.number===q.number);if(!k)continue;
     const qid=JSON.stringify([s.key,q.number]);const mcq=section==="II"?parseMultipleChoice(q.text):null;
     const choices=mcq?.options.map(o=>o.value)??(section==="VII"?s.expressions:undefined);const raw=k.acceptedAnswers[0]??"";const answer=mcq?.options.find(o=>o.label.toLowerCase()===raw.trim().toLowerCase())?.value??raw;
     const passage=s.passages.find(p=>p.key===q.passageKey)?.text??(s.passages.length===1?s.passages[0].text:undefined);
     if(section==="V"&&!passage)continue;
     const item:StudentPracticeItem={id:"past:"+id+":"+qid,topic:label(section),category:section==="VIII"||section==="IX"?"writing":"exam",text:mcq?.prompt??q.text,answer,alternatives:k.acceptedAnswers,options:choices,context:passage,instruction:s.instructions,hint:k.explanation??"",source:"Published paper · "+paper.year+" · "+paper.region,reviewOnly:section==="VIII"||section==="IX"||!answer};
     candidates.push({item,origin:{kind:"past",key,questionId:qid,paperId:id,revision:paper.revision,sectionKey:s.key,number:q.number},answer:d?.[qid]?.answer,checked:!!d?.[qid]?.result});
    }
   }
  }
  return {section,questions:combineUnitQuestions(section,candidates)};
 });
 const [active,setActive]=useState<string|null>(null);const chosen=sections.find(s=>s.section===active);
 if(chosen)return <CombinedSession key={unit+":"+skill+":"+active} uid={uid} unit={unit} skill={skill} section={chosen.section} questions={chosen.questions} generating={generating===chosen.section} generationError={generationError} onGenerate={()=>void generate(chosen.section)} canGenerate={!!token&&!generating} onBack={()=>setActive(null)}/>;
 return <section className="space-y-3"><Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="size-4"/> Back to units</Button><h2 className="text-xl font-bold">{title}</h2><p className="capitalize text-sm text-muted-foreground">Unit {unit} · {skill}</p>
 {generationError&&<p role="alert" className="text-sm text-destructive">{generationError}</p>}{uid&&!ready&&<p className="text-xs text-muted-foreground">Loading saved progress…</p>}{error&&<p role="alert">Saved progress could not be loaded.</p>}{(papers.error||details.error)&&<p role="alert">Published questions could not load. <Button size="sm" variant="outline" onClick={()=>{void papers.refetch();void details.refetch();}}>Retry</Button></p>}
 {related.length===0?<p className="text-sm text-muted-foreground">This skill does not have a written exam section. Audio-based practice needs separate integration.</p>:sections.map(({section,questions})=>{const choice=section==="VIII"||section==="IX";const total=choice&&questions.length?1:questions.length;const done=choice?Number(questions.some(q=>q.checked)):questions.filter(q=>q.checked).length;return <button key={section} type="button" disabled={!!generating} onClick={()=>questions.length?setActive(section):void generate(section)} className="flex w-full items-center gap-3 rounded-xl border bg-card p-3 text-left disabled:opacity-60"><span className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-sm font-bold text-primary">{section}</span><span className="min-w-0 flex-1"><span className="block font-semibold">{label(section)}</span><span className="block text-xs text-muted-foreground">{questions.length?done+"/"+total+" checked":uid&&(papers.isPending||details.isPending)?"Checking available questions…":"Generate practice questions"}</span><span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{width:(total?done/total*100:0)+"%"}}/></span></span>{generating===section?<Loader2 className="size-4 animate-spin"/>:questions.length?<ChevronRight className="size-4 text-muted-foreground"/>:<span className="inline-flex items-center gap-1 text-sm font-semibold text-primary"><Sparkles className="size-4"/> Generate</span>}</button>;})}
 </section>;
}
function CombinedSession({uid,unit,skill,section,questions,onBack,onGenerate,generating,generationError,canGenerate}:{uid?:string;unit:number;skill:PracticeSkill;section:string;questions:CombinedQuestion[];onBack:()=>void;onGenerate:()=>void;generating:boolean;generationError:string;canGenerate:boolean}){
 const [index,setIndex]=useState(()=>Math.max(0,questions.findIndex(q=>!q.checked)));const [layout,setLayout]=useState<"single"|"all">("single");const checking=useRef(false);
 const [values,setValues]=useState<Record<string,string>>({});const [results,setResults]=useState<Record<string,boolean>>({});const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 const choice=section==="VIII"||section==="IX";
 const [selected,setSelected]=useState<string|null>(null);
 const chosen=questions.find(q=>q.item.id===selected)??questions.find(q=>q.checked||results[q.item.id])??questions.find(q=>q.answer?.trim())??questions[0];
 const q=choice?chosen:questions[Math.min(index,Math.max(0,questions.length-1))];
 const answerFor=(item:CombinedQuestion)=>values[item.item.id]??item.answer??"";
 const isChecked=(item:CombinedQuestion)=>!!(results[item.item.id]||item.checked);
 const done=choice?Number(!!q&&isChecked(q)):questions.filter(q=>q.checked||results[q.item.id]).length;
 const total=choice?1:questions.length;
 async function check(items:CombinedQuestion[]){if(checking.current)return;const pending=items.filter(item=>!isChecked(item)&&answerFor(item).trim());if(!pending.length)return;checking.current=true;setBusy(true);setError("");
  try{for(const q of pending){const value=answerFor(q);
   if(uid){for(const o of q.origins){
    if(o.kind==="today"){const d=await getLearning<TodayExamSaved>(uid,"draft",o.key);const item=d?.items.find(x=>x.id===o.questionId);if(!d||!item)continue;if(d.checked[o.questionId])continue;
     const writing=item.category==="writing";await putLearning(uid,"attempt",JSON.stringify([12,unit,"exam-study",o.key,o.questionId]),{grade:12,unit,skill:"exam-study",scope:"exam-study:"+section+":"+o.key,question:o.questionId,answer:value,correct:!writing&&studyMatch(item,value),assisted:false,reviewRequired:writing},true);
     await putLearning(uid,"draft",o.key,{...d,answers:{...d.answers,[o.questionId]:value},checked:{...d.checked,[o.questionId]:true}},true);
    }else if(o.kind==="textbook"){const d=await getLearning<Draft>(uid,"draft",o.key)??{answers:{},checked:{},index:0,layout:"single"};if(d.checked[o.questionId])continue;
     if(!q.item.reviewOnly)await putLearning(uid,"attempt",JSON.stringify([12,unit,skill,o.key,o.questionId]),{grade:12,unit,skill,scope:o.key,question:o.questionId,answer:value,correct:[q.item.answer,...(q.item.alternatives??[])].some(a=>isAnswerMatch(value,a))},true);
     await putLearning(uid,"draft",o.key,{...d,answers:{...d.answers,[o.questionId]:value},checked:{...d.checked,[o.questionId]:true}},true);
    }else{const d=await getLearning<Record<string,PastAttempt>>(uid,"draft",o.key)??{};if(d[o.questionId]?.result)continue;
     const accepted=[q.item.answer,...(q.item.alternatives??[])].filter(Boolean);const status=q.item.reviewOnly?"self_review":accepted.some(a=>isAnswerMatch(value,a))?"correct":"not_matched";
     await putLearning(uid,"draft",o.key,{...d,[o.questionId]:{answer:value,result:{status,acceptedAnswers:accepted,explanation:q.item.hint||null,markingCriteria:null}}},true);
    }
   }}
   setResults(r=>({...r,[q.item.id]:true}));}
  }catch{setError("Could not save all progress. Retry to finish saving.");}finally{checking.current=false;setBusy(false);}
 }
 if(!q)return <Button onClick={onBack}>Back to sections</Button>;
 return <section className="space-y-3"><Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="size-4"/> Back to sections</Button><h3 className="font-semibold">Section {section} · {label(section)}</h3><p className="text-sm text-muted-foreground">{done}/{total} checked{!choice&&(layout==="single"?" · Question "+(index+1)+"/"+questions.length:" · All questions")}</p><div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{width:done/total*100+"%"}}/></div>
 {choice?<fieldset className="space-y-2 rounded-xl border bg-card p-3"><legend className="text-sm font-semibold">Choose one prompt</legend>{questions.map(item=><label key={item.item.id} className="flex gap-2 text-sm"><input type="radio" name="unit-writing-choice" disabled={busy} checked={q.item.id===item.item.id} onChange={()=>setSelected(item.item.id)}/>{item.item.text}</label>)}</fieldset>:<div role="group" aria-label="Question display" className="grid grid-cols-2 gap-1 rounded-lg border bg-card p-1">{(["single","all"] as const).map(mode=><Button key={mode} size="sm" aria-pressed={layout===mode} variant={layout===mode?"default":"ghost"} disabled={busy} onClick={()=>setLayout(mode)}>{mode==="single"?"One by One":"All at Once"}</Button>)}</div>}
 {(choice?[q]:layout==="all"?questions:[q]).map((q,i,visible)=>{const value=answerFor(q),checked=isChecked(q);return <article key={q.item.id} className="space-y-3 rounded-xl border bg-card p-4"><p className="text-xs font-semibold text-primary">Question {choice?1:layout==="all"?i+1:index+1}</p><p className="text-sm">{q.item.instruction}</p>{q.item.context&&(i===0||visible[i-1].item.context!==q.item.context)&&<PracticeReference key={q.item.context} context={q.item.context} required={["V","VI","VII"].includes(section)}/>}<p className="whitespace-pre-wrap font-medium">{q.item.text}</p>{q.item.options?.length?<ExamChoiceRow options={q.item.options} value={value} disabled={checked||busy} onChange={v=>setValues(a=>({...a,[q.item.id]:v}))}/>:<ExamWrittenAnswer key={q.item.id} value={value} disabled={checked||busy} rows={q.item.reviewOnly?8:3} onChange={v=>setValues(a=>({...a,[q.item.id]:v}))}/>}
 {checked?<div className="rounded-lg border p-3 text-sm"><p className="font-semibold">{q.item.reviewOnly?"Self review":studyMatch(q.item,value)?"Matches suggested answer":"Review suggested answer"}</p>{q.item.answer&&<p>{q.item.answer}</p>}</div>:<Button disabled={busy||!value.trim()} onClick={()=>void check([q])}>{busy?"Saving…":"Check answer"}</Button>}</article>;})}{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{!choice&&layout==="all"&&<Button className="w-full" disabled={busy||!questions.some(item=>!isChecked(item)&&answerFor(item).trim())} onClick={()=>void check(questions)}>{busy?"Saving…":"Check All Answers"}</Button>}
 <div className="flex flex-wrap items-center justify-between gap-2"><Button variant="outline" disabled={busy||generating||!canGenerate} onClick={onGenerate}>{generating?<Loader2 className="size-4 animate-spin"/>:<Sparkles className="size-4"/>}{generating?"Generating…":"Generate More"}</Button>{generationError&&<p role="alert" className="w-full text-sm text-destructive">{generationError}</p>}</div>{choice&&done===1&&<Button onClick={onBack}>Finish practice</Button>}{!choice&&layout==="single"&&<div className="flex justify-between"><Button variant="outline" disabled={busy||index===0} onClick={()=>setIndex(i=>i-1)}>Previous</Button><Button disabled={busy||index>=questions.length-1} onClick={()=>setIndex(i=>i+1)}>Next</Button></div>}</section>;
}
