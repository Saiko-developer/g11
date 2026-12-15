import {useEffect,useId,useRef,useState} from "react";
import {CircleHelp,X,Info,BookOpenCheck,MessageCircle,Timer,Target,Heart} from "lucide-react";

type GuidePage="unit"|"section"|"exam";
const guides:Record<GuidePage,{title:string;steps:string[]}>={
  "unit": {
    "title": "By Unit",
    "steps": [
      "ဒီနေရာလေးမှာ သင်ယူထားတဲ့ Unit တစ်ခုချင်းစီကို စာမေးပွဲပုံစံ မေးခွန်းတွေနဲ့ ပြန်လည်လေ့ကျင့်နိုင်ပါတယ်။ သင်ခန်းစာတွေကို မှတ်မိရုံသာမက နားလည်ပြီး ကိုယ်တိုင်ဖြေဆိုတတ်လာဖို့ ရည်ရွယ်ထားတာပါ။",
      "ကိုယ်သင်ယူထားတဲ့ Unit နဲ့ လေ့ကျင့်ချင်တဲ့ Section ကို ရွေးပါ။ မေးခွန်းတွေကို သေချာဖတ်ပြီး ကိုယ်တိုင် စဉ်းစားဖြေဆိုကြည့်ပါ။ အဖြေစစ်ဆေးပြီးတဲ့အခါ ဘာကြောင့်မှန်တယ်၊ ဘာကြောင့်မှားတယ်ဆိုတာ နားလည်အောင် လေ့လာပါ။ ထပ်မံလေ့ကျင့်ချင်ရင် Generate More ကို အသုံးပြုနိုင်ပါတယ်။",
      "နားမလည်တဲ့ မေးခွန်းတွေ၊ ဝေါဟာရတွေနဲ့ သဒ္ဒါအသုံးအနှုန်းတွေ ရှိလာရင် Popup Saya Owl ကို ဖွင့်ပြီး မေးမြန်းနိုင်ပါတယ်။ အဖြေကို တန်းမမေးဘဲ ဘယ်လိုစဉ်းစားရမလဲ၊ ဘာကြောင့် ဒီလိုဖြေရတာလဲဆိုတာ မေးကြည့်ပါ။ နားမလည်သေးရင်လည်း နားလည်တဲ့အထိ ထပ်မေးနိုင်ပါတယ်။",
      "သင်ခန်းစာတွေကို ပိုနားလည်လာပြီး ဝေါဟာရ၊ သဒ္ဒါနဲ့ မေးခွန်းဖြေဆိုပုံတွေကို ပိုကျွမ်းကျင်လာမယ်။ ကိုယ်တိုင် စဉ်းစားဖြေဆိုနိုင်စွမ်းလည်း တိုးတက်လာမှာပါ။",
      "မသိသေးတာကို မေးမြန်းဖို့ မတွန့်ဆုတ်ပါနဲ့နော်။ မေးခွန်းမေးခြင်းကလည်း သင်ယူခြင်းတစ်မျိုးပါပဲ။ အဖြေမှားတိုင်း စိတ်မပျက်ဘဲ အမှားတွေကနေ သင်ယူပြီး တစ်ဆင့်ချင်း ရှေ့ဆက်ကြမယ်။"
    ]
  },
  "section": {
    "title": "Mixed Units",
    "steps": [
      "သင်ယူပြီးသား သင်ခန်းစာတွေကို မမေ့သွားအောင် မတူညီတဲ့ Unit တွေက မေးခွန်းတွေကို စုပေါင်းပြီး ပြန်လည်လေ့ကျင့်နိုင်တဲ့ နေရာလေးပါ။",
      "Finished Units နဲ့ သင်ယူပြီးသား Unit တွေကို ပြန်လေ့ကျင့်နိုင်သလို Any Unit နဲ့လည်း ကိုယ်နှစ်သက်တဲ့ Unit တွေကို ရွေးချယ်နိုင်ပါတယ်။ ပြီးရင် လေ့ကျင့်ချင်တဲ့ Exam Section တွေကို ရွေးပါ။ မေးခွန်းအရေအတွက်ကို စာမေးပွဲပုံစံအလိုက် သတ်မှတ်ပေးပါမယ်။ ကိုယ်မှတ်မိသလောက် အရင်ဆုံး စမ်းဖြေကြည့်ပါ။",
      "သင်ယူခဲ့တာတွေ မေ့နေရင်၊ မေးခွန်းတွေ ဖြေဆိုဖို့ ခက်ခဲနေရင် Popup Saya Owl ကို အကူအညီတောင်းနိုင်ပါတယ်။ သက်ဆိုင်ရာ သဒ္ဒါစည်းမျဉ်းတွေကို ပြန်ရှင်းပြခိုင်းတာ၊ ဥပမာတွေနဲ့ သင်ပေးဖို့ တောင်းဆိုတာတွေ ပြုလုပ်နိုင်ပါတယ်။ နားလည်သွားတဲ့အခါ ကိုယ်တိုင် ပြန်ဖြေကြည့်ပါ။",
      "သင်ယူခဲ့တဲ့ စာတွေကို ပိုမှတ်မိလာမယ်။ မတူညီတဲ့ မေးခွန်းပုံစံတွေကို စဉ်းစားဖြေဆိုတတ်လာပြီး ဘယ်သင်ခန်းစာတွေကို ထပ်မံလေ့လာဖို့ လိုအပ်နေသေးလဲဆိုတာ သိလာနိုင်ပါတယ်။",
      "မေ့သွားတာက သဘာဝပါ။ အရေးကြီးတာက ပြန်လည်လေ့လာပြီး ဆက်လက်ကြိုးစားဖို့ပါပဲ။ သူများထက် ပိုတော်ဖို့ထက် မနေ့က ကိုယ့်ထက် ဒီနေ့ ပိုတိုးတက်လာဖို့ ကြိုးစားကြည့်ပါနော်။"
    ]
  },
  "exam": {
  "title": "Exam",
  "steps": [
    "ဒီနေရာလေးမှာ စာမေးပွဲအတွက် ကိုယ်တိုင်လေ့ကျင့်ပြီး ကိုယ့်ရဲ့ အရည်အချင်းကို စမ်းသပ်နိုင်ပါတယ်။ Past Questions မှာ နှစ်နဲ့ ဒေသအမျိုးမျိုးက ထုတ်ပြန်ထားတဲ့ မေးခွန်းဟောင်းတွေကို Section အလိုက် စုပေါင်းလေ့ကျင့်နိုင်ပါတယ်။",
    "ကိုယ်အားနည်းတဲ့ Section ကနေ စတင်ပါ။ မေးခွန်းကို သေချာဖတ်ပြီး ကိုယ်တိုင် စဉ်းစားဖြေကြည့်ပါ။ Letter နဲ့ Essay မှာ ရွေးချယ်စရာတွေထဲက တစ်ပုဒ်ရွေးပြီး ရေးသားပါ။ My Papers & Practice Sets မှာ သိမ်းထားတဲ့ လေ့ကျင့်ခန်းတွေကို ပြန်ဆက်နိုင်ပါတယ်။",
    "AI Mock Exam မှာ စာမေးပွဲအပြည့် သို့မဟုတ် လိုချင်တဲ့ အပိုင်းတွေကို ရွေးပြီး အချိန်သတ်မှတ်ချက်နဲ့ စမ်းဖြေကြည့်ပါ။ ဖြေနေစဉ် AI အကူအညီနဲ့ အဖြေတွေကို မကြည့်ဘဲ ကိုယ်တိုင် ကြိုးစားပါ။ ဖြေပြီးမှ အဖြေတွေကို စစ်ဆေးပါ။",
    "Exam Results မှာ ရရှိထားတဲ့ အမှတ်နဲ့ Section အလိုက် ရလဒ်တွေကို ကြည့်နိုင်ပါတယ်။ Mistake Notebook မှာ မှားခဲ့တဲ့ အဖြေတွေကို ပြန်လေ့လာပြီး လိုအပ်ရင် By Unit နဲ့ Mixed Units မှာ ထပ်လေ့ကျင့်ပါ။",
    "ရလဒ်တစ်ခုတည်းနဲ့ ကိုယ့်ရဲ့ အရည်အချင်းအားလုံးကို မဆုံးဖြတ်ပါနဲ့နော်။ အမှားတွေက နောက်ထပ် ဘာလေ့လာရမလဲဆိုတာ သိစေပါတယ်။ နေ့တိုင်း နည်းနည်းစီ ကြိုးစားပြီး ကိုယ့်ရဲ့ ရည်မှန်းချက်ဆီ ဆက်လျှောက်ကြမယ်။"
  ]
}
};
const legacyLearning:Record<GuidePage,string>={
  "unit": "ကိုယ်သင်ယူထားတဲ့ Unit နဲ့ လေ့ကျင့်ချင်တဲ့ သင်ခန်းစာအပိုင်းကို ရွေးပါ။ One by One သို့မဟုတ် All at Once နဲ့ ကိုယ်တိုင် စဉ်းစားဖြေဆိုကြည့်ပါ။ အဖြေစစ်ဆေးပြီးတဲ့အခါ ဘာကြောင့်မှန်တယ်၊ ဘာကြောင့်မှားတယ်ဆိုတာ နားလည်အောင် လေ့လာပါ။",
  "section": "Finished Units နဲ့ သင်ယူပြီးသား Unit တွေကို ပြန်လေ့ကျင့်နိုင်သလို Any Unit နဲ့လည်း ကိုယ်နှစ်သက်တဲ့ Unit တွေကို ရွေးနိုင်ပါတယ်။ လေ့ကျင့်ချင်တဲ့ Practice Focus နဲ့ မေးခွန်းအရေအတွက်ကို ရွေးပြီး Start Mixed Practice ကို နှိပ်ပါ။ ကိုယ်မှတ်မိသလောက် အရင်ဆုံး စမ်းဖြေကြည့်ပါ။",
  "exam": "ကိုယ်အားနည်းတဲ့ စာမေးပွဲလေ့ကျင့်ခန်းအမျိုးအစားကနေ စတင်ကြည့်ပါ။ ရရှိနိုင်တဲ့ မေးခွန်းတွေကို စာမေးပွဲဖြေဆိုရမယ့် ပုံစံအတိုင်း လေ့ကျင့်ပါ။ မေးခွန်းရဲ့ ညွှန်ကြားချက်ကို သေချာဖတ်ပြီး အဖြေတွေကို စနစ်တကျ ရေးသားပါ။"
};
export function PracticePageGuide({page,grade}:{page:GuidePage;grade:10|11|12}){
 const [open,setOpen]=useState(false);
 const id=useId(),root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const guide=guides[page],steps=grade===12?guide.steps:guide.steps.map((step,i)=>i===1?legacyLearning[page]:step);
 const icons=[Info,BookOpenCheck,page==="exam"?Timer:MessageCircle,Target,Heart];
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
  {open&&<aside id={id} aria-label={guide.title+" guidelines"} className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] max-h-[min(65dvh,32rem)] overflow-y-auto [scrollbar-width:thin] [scrollbar-color:var(--muted-foreground)_transparent] [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-muted-foreground/40 [&::-webkit-scrollbar-track]:bg-transparent rounded-xl border border-primary/30 bg-card/95 p-4 text-card-foreground shadow-lg" lang="my">
   <div className="flex items-center justify-end"><button type="button" aria-label="Close guidelines" onClick={()=>{setOpen(false);trigger.current?.focus();}} className="grid size-7 shrink-0 place-items-center rounded-md hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"><X className="size-4" aria-hidden="true"/></button></div>
   <ul className="divide-y divide-border/60">{steps.map((step,i)=>{const Icon=icons[i];return <li key={i} className="flex items-start gap-3 py-3 text-sm leading-relaxed"><Icon className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true"/><p>{step}</p></li>;})}</ul>
  </aside>}
 </div>;
}
