import {writingSetComplete} from "@/lib/writing-choice";
import {getLearning,learningList,putLearning} from "@/lib/offline-learning";
import {examPracticeItems} from "@/lib/past-papers/exam-practice";
import type {MockExamPaper} from "@/lib/mockExam";
import type {TopicItem} from "@/lib/past-papers/topic-bank";
export type TodayExamSaved={items:TopicItem[];answers:Record<string,string>;checked:Record<string,boolean>;mode:"guided"|"independent";index:number;setId?:string;unit?:number;section?:string;usedSets?:string[];units?:number[]};
export const todayExamKey=(taskId:string,section:string)=>"today-exam:v1:"+taskId+":"+section;
const pending=new Map<string,Promise<TodayExamSaved>>();
let queue:Promise<unknown>=Promise.resolve();
export function prepareTodayExam(uid:string,token:string,unit:number,taskId:string,section:string,more=false,options?:{appendWithoutCompletion?:boolean;units?:number[]}):Promise<TodayExamSaved>{
 const selectedUnits=[...new Set(options?.units??[unit])].filter(n=>Number.isInteger(n)&&n>=1&&n<=12).sort((a,b)=>a-b);
 if(!selectedUnits.length)return Promise.reject(Error("Select valid units."));
 const key=todayExamKey(taskId,section),requestKey=uid+":"+key;
 const running=pending.get(requestKey);if(running)return running;
 const run=async()=>{
  const old=await getLearning<TodayExamSaved>(uid,"draft",key);
  if(old?.items.length&&!more)return old;
  if(more&&!options?.appendWithoutCompletion&&(!old||!writingSetComplete(old.items,old.checked??{},section)))throw Error("Finish this practice set first.");
  if(!navigator.onLine||!token)throw Error("Connect to the internet to prepare new questions.");
  const rows=await learningList<TodayExamSaved>(uid,"draft");
  const excludeSets=[...new Set(rows.filter(r=>r.id.startsWith("today-exam:v1:")&&r.data&&JSON.stringify(r.data.units??[r.data.unit])===JSON.stringify(selectedUnits)&&r.data.section===section).flatMap(r=>[...(r.data.usedSets??[]),...(r.data.setId?[r.data.setId]:[])]))];
  let response:Response|undefined;let data:{paper?:MockExamPaper;setId?:string;error?:string;preparing?:boolean}|undefined;
  for(let i=0;i<4;i++){
   response=await fetch("/api/mock-exam",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({grade:12,unit,units:selectedUnits,sections:[section.split("-")[0]],count:10,practiceSection:section,sharedPractice:true,excludeSets})});
   data=await response.json();
   if(response.status!==409||!data?.preparing)break;
   if(i<3)await new Promise(resolve=>setTimeout(resolve,2000*(i+1)));
  }
  if(!response?.ok||!data?.paper||!data.setId)throw Error(data?.error??"Could not prepare questions.");
  const items=examPracticeItems(data.paper,section).map(q=>({...q,id:data!.setId+":"+q.id}));
  if(!items.length)throw Error("No usable questions returned.");
  const next:TodayExamSaved={items,answers:{},checked:{},mode:old?.mode??"guided",index:0,setId:data.setId,unit,units:selectedUnits,section,usedSets:[...new Set([...(old?.usedSets??[]),...(old?.setId?[old.setId]:[]),data.setId])]};
  if(old&&more)await putLearning(uid,"draft",key+":archive:"+crypto.randomUUID(),{...old,unit,section},true);
  await putLearning(uid,"draft",key,next,true);
  if(!await getLearning(uid,"draft",key))throw Error("Could not save prepared questions.");
  return next;
 };
 const promise=queue.catch(()=>{}).then(run);queue=promise.catch(()=>{});pending.set(requestKey,promise);
 void promise.finally(()=>{if(pending.get(requestKey)===promise)pending.delete(requestKey);}).catch(()=>{});
 return promise;
}
