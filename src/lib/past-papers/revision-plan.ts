import type {TopicItem} from "./topic-bank";
export type ReviewEntry={question:TopicItem;mastered:boolean;misses:number;updatedAt:number};
export type RevisionTask={id:string;title:string;minutes:number;items:TopicItem[]};
export type RevisionDay={date:string;minutes:15|30|60;tasks:RevisionTask[];checked:Record<string,boolean>};
export function localDay(date=new Date()){return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");}
export function due(entry:ReviewEntry,now:number){return !entry.mastered||now-entry.updatedAt>=3*86400000;}
export function makePlan(date:string,minutes:15|30|60,entries:ReviewEntry[],bank:TopicItem[],poetry:TopicItem[],now:number,phase:"foundation"|"consolidation"|"exam-review"|"light-review"="foundation"):RevisionDay{
 const base=minutes===15?6:minutes===30?12:24;const limit=phase==="light-review"?Math.max(3,Math.floor(base/2)):base;
 const tasks:RevisionTask[]=[];const used=new Set<string>();
 const add=(id:string,title:string,pool:TopicItem[],count:number)=>{const items=pool.filter(q=>!used.has(q.id)&&!!q.answer.trim()&&q.category!=="writing").slice(0,Math.max(0,Math.min(count,limit-used.size)));for(const q of items)used.add(q.id);if(items.length)tasks.push({id,title,minutes:0,items});};
 const pending=entries.filter(e=>!e.mastered).sort((a,b)=>b.misses-a.misses||a.updatedAt-b.updatedAt);
 const mastered=entries.filter(e=>e.mastered&&due(e,now)).sort((a,b)=>a.updatedAt-b.updatedAt);
 // Rotate source questions each day; do not generate content.
 const rotate=(items:TopicItem[])=>{if(!items.length)return items;const offset=Number(date.replaceAll("-",""))%items.length;return [...items.slice(offset),...items.slice(0,offset)];};
 add("mistakes","Review weak questions",pending.map(e=>e.question),Math.ceil(limit*(phase==="foundation"?0.5:phase==="consolidation"?0.6:0.75)));
 add("spaced","Spaced repetition",mastered.map(e=>e.question),Math.max(1,Math.floor(limit/4)));
 const weak=new Set(pending.map(e=>e.question.topic));
 const prioritize=(items:TopicItem[])=>[...items.filter(q=>weak.has(q.topic)),...items.filter(q=>!weak.has(q.topic))];
 const grammar=rotate(bank.filter(q=>q.category==="grammar"));
 add("grammar",phase==="exam-review"?"Exam grammar revision":"Grammar practice",[...grammar.filter(q=>weak.has(q.topic)),...grammar.filter(q=>!weak.has(q.topic))],Math.max(1,Math.floor((limit-used.size)/2)));
 add("reading",phase==="light-review"?"Light reading & vocabulary recap":"Reading & vocabulary",prioritize(rotate(bank.filter(q=>["reading","vocabulary"].includes(q.category)))),Math.max(1,Math.floor((limit-used.size)/2)));
 add("poetry","Poetry practice",prioritize(rotate(poetry)),Math.max(1,limit-used.size));
 if(used.size<limit)add("mixed","Mixed revision",rotate(bank),limit-used.size);
 const total=tasks.reduce((s,t)=>s+t.items.length,0);let remaining=minutes;
 tasks.forEach((t,i)=>{t.minutes=i===tasks.length-1?remaining:Math.min(remaining-(tasks.length-i-1),Math.max(1,Math.round(minutes*t.items.length/total)));remaining-=t.minutes;});
 return {date,minutes,tasks,checked:{}};
}
export function completed(day:RevisionDay){return day.tasks.length>0&&day.tasks.every(t=>t.items.every(q=>day.checked[q.id]));}
export function streak(days:Record<string,RevisionDay>,today:string){const d=new Date(today+"T12:00:00");if(!completed(days[today]??{tasks:[],checked:{},date:today,minutes:15}))d.setDate(d.getDate()-1);let n=0;while(days[localDay(d)]&&completed(days[localDay(d)])){n++;d.setDate(d.getDate()-1);}return n;}
