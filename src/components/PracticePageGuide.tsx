import {useEffect,useId,useRef,useState} from "react";
import {CircleHelp,X} from "lucide-react";

type GuidePage="unit"|"section"|"exam";
const guides:Record<GuidePage,{title:string;steps:string[];legacy?:string[]}>={
 unit:{title:"By Unit",steps:[
  "လေ့ကျင့်လိုသော Unit နှင့် Reading၊ Vocabulary၊ Grammar စသည့် အပိုင်းကို ရွေးချယ်ပါ။",
  "သက်ဆိုင်ရာ Exam Section ကို ရွေး၍ မေးခွန်းများ ဖြေဆိုပါ။ မေးခွန်းမရှိသေးပါက Generate ကို နှိပ်နိုင်ပါသည်။",
  "One by One သို့မဟုတ် All at Once ကို ရွေးချယ်နိုင်ပါသည်။",
  "ကိုယ်တိုင်ဖြေဆိုပြီးမှ အဖြေစစ်ဆေးပါ။ လိုအပ်မှသာ View Reference ကို ဖွင့်ပါ။",
  "ထပ်မံလေ့ကျင့်လိုပါက Generate More ကို နှိပ်ပါ။"
 ],legacy:["လေ့ကျင့်လိုသော Unit နှင့် သင်ခန်းစာအပိုင်းကို ရွေးချယ်ပါ။","One by One သို့မဟုတ် All at Once ကို ရွေးပြီး မေးခွန်းများ ဖြေဆိုပါ။","Check Answer သို့မဟုတ် Check All Answers ဖြင့် အဖြေစစ်ဆေးပါ။"]},
 section:{title:"Mixed Units",steps:[
  "Finished Units သည် သင်ယူပြီးသော Unit များအတွက် ဖြစ်ပါသည်။ Any Unit ဖြင့် မည်သည့် Unit ကိုမဆို ရွေးချယ်နိုင်ပါသည်။",
  "ပြန်လည်လေ့ကျင့်လိုသော Unit များကို ရွေးချယ်ပါ။",
  "ဖြေဆိုလိုသော Exam Section တစ်ခု သို့မဟုတ် တစ်ခုထက်ပို၍ ရွေးချယ်ပါ။",
  "မေးခွန်းအရေအတွက်ကို စာမေးပွဲအပိုင်းအလိုက် အလိုအလျောက် သတ်မှတ်ပေးပါသည်။",
  "Start Mixed Practice ကို နှိပ်ပါ။ မေးခွန်းမလုံလောက်ပါက AI ဖြင့် ပြင်ဆင်နိုင်ပါသည်။",
  "ကိုယ်တိုင်ဖြေဆိုပြီး အဖြေစစ်ဆေးပါ။ ထပ်မံလေ့ကျင့်လိုပါက Generate More ကို နှိပ်ပါ။"
 ],legacy:["Finished Units သို့မဟုတ် Any Unit ကို ရွေးချယ်ပါ။","လေ့ကျင့်လိုသော Unit များနှင့် Practice Focus ကို ရွေးပါ။","မေးခွန်းအရေအတွက် ရွေး၍ Start Mixed Practice ကို နှိပ်ပါ။","ကိုယ်တိုင်ဖြေဆိုပြီး အဖြေစစ်ဆေးပါ။"]},
 exam:{title:"Exam Practice",steps:[
  "စာမေးပွဲပုံစံအတိုင်း လေ့ကျင့်လိုသော Exam Section ကို ရွေးချယ်ပါ။",
  "ရှိပြီးသား မေးခွန်းများ၊ မေးခွန်းဟောင်းများ သို့မဟုတ် AI ဖြင့် ပြင်ဆင်ထားသော မေးခွန်းများကို ရရှိနိုင်သည့်အတိုင်း လေ့ကျင့်ပါ။",
  "မေးခွန်းညွှန်ကြားချက်ကို ဖတ်ပြီး ကိုယ်တိုင်ဖြေဆိုပါ။",
  "အဖြေများကို စစ်ဆေး၍ အမှားများကို ပြန်လည်လေ့လာပါ။"
 ],legacy:["စာမေးပွဲလေ့ကျင့်ခန်းအမျိုးအစားကို ရွေးချယ်ပါ။","မေးခွန်းညွှန်ကြားချက်အတိုင်း ကိုယ်တိုင်ဖြေဆိုပါ။","အဖြေများကို စစ်ဆေး၍ အမှားများကို ပြန်လည်လေ့လာပါ။"]}
};
export function PracticePageGuide({page,grade}:{page:GuidePage;grade:10|11|12}){
 const [open,setOpen]=useState(false);
 const id=useId(),root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const guide=guides[page],steps=grade===12?guide.steps:guide.legacy??guide.steps;
 useEffect(()=>{
  if(!open)return;
  const keydown=(event:KeyboardEvent)=>{if(event.key==="Escape"){setOpen(false);trigger.current?.focus();}};
  const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};
  document.addEventListener("keydown",keydown);
  document.addEventListener("pointerdown",outside);
  return()=>{document.removeEventListener("keydown",keydown);document.removeEventListener("pointerdown",outside);};
 },[open]);
 return <div ref={root} className="relative shrink-0">
  <button ref={trigger} type="button" aria-label={guide.title+" help"} title="အသုံးပြုပုံ လမ်းညွှန်" aria-expanded={open} aria-controls={open?id:undefined} onClick={()=>setOpen(v=>!v)} className="grid size-9 place-items-center rounded-full border border-primary/40 text-primary hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary">
   <CircleHelp className="size-5" aria-hidden="true"/>
  </button>
  {open&&<aside id={id} aria-label={guide.title+" guidelines"} className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] max-h-[min(65dvh,32rem)] overflow-y-auto rounded-xl border border-primary/30 bg-card/95 p-4 text-card-foreground shadow-lg" lang="my">
   <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold text-primary">အသုံးပြုပုံ လမ်းညွှန်</h3><p className="text-xs text-muted-foreground" lang="en">{guide.title}</p></div><button type="button" aria-label="Close guidelines" onClick={()=>{setOpen(false);trigger.current?.focus();}} className="grid size-7 shrink-0 place-items-center rounded-md hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"><X className="size-4" aria-hidden="true"/></button></div>
   <ol className="mt-4 space-y-3">{steps.map((step,i)=><li key={i} className="flex items-start gap-2 text-sm leading-relaxed"><span className="mt-0.5 shrink-0 font-semibold text-primary" aria-hidden="true">{String(i+1).padStart(2,"0")}.</span><span>{step}</span></li>)}</ol>
  </aside>}
 </div>;
}
