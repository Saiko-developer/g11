import type {Lesson} from "./catalog";
import type {Clip,Segment,BoardElement} from "./schema";
export function fixture(lesson:Lesson):Clip {
 const elements=(id:string,cue:string,text:string,y:number,color:"ink"|"blue"|"green"="ink"):BoardElement=>({type:"text",id,cue,text,x:70,y,size:"lg",color});
 const seg=(narration:string,els:BoardElement[],first=false):Segment=>({newBoard:first,...(first?{boardTitle:lesson.title,boardPlan:"Title at y 80; main text at y 185; structure and notes below."}:{}),narration,elements:els});
 let segments:Segment[];
 if(!lesson.exercise){
   const src=JSON.parse(lesson.source), en=src.examples[0].en as string, word=lesson.title;
   segments=[
    seg(`ဒီနေ့ ${word} ဆိုတဲ့ modal verb ကို လေ့လာပါမယ်။ ${en} ဒီဝါကျမှာ အထောက်အကူပြုကြိယာကို သတိပြုပါ။`,[elements("title",word,word+" · Modal auxiliary",90,"blue"),{type:"text",id:"example",cue:en,text:en.match(/.{1,44}(?:\s|$)|\S+/g)?.map(x=>x.trim()).join("\n")||en,x:70,y:190,size:"md",color:"ink"}],true),
    seg("Subject နောက်မှာ Modal verb လိုက်ပြီး Base verb ကို သုံးရပါတယ်။ ကြိယာအရင်းကို ပြောင်းစရာ မလိုပါဘူး။",[
     elements("s","Subject","Subject",330),{type:"arrow",id:"a",cue:"နောက်မှာ",x1:245,y1:318,x2:330,y2:318,color:"ink"},
     {type:"text",id:"m",cue:"Modal verb",text:word.toLowerCase(),x:350,y:330,size:"lg",color:"blue"},
     {type:"arrow",id:"a2",cue:"လိုက်ပြီး",x1:500,y1:318,x2:600,y2:318,color:"ink"},
     {type:"text",id:"v",cue:"Base verb",text:"Base verb",x:620,y:330,size:"lg",color:"green"},
     {type:"highlight",id:"h",cue:"ကြိယာအရင်း",target:"v",style:"underline",color:"green"}]),
    seg("ဒီပုံစံကို အသုံးချပြီး ကိုယ်ပိုင်ဝါကျတစ်ကြောင်း ဖန်တီးကြည့်ပါ။", [elements("try","ကိုယ်ပိုင်ဝါကျ","Try your own sentence",470,"blue")])
   ];
 } else if(lesson.section==="Writing"){
   segments=[
    seg(lesson.id==="writing-a"
      ?"မေးခွန်းကို အရင်ဖတ်ပါ။ In pairs, complete the table with examples of good and bad manners for an interview. ကိုယ်ပိုင်အတွေးတွေကို အမျိုးအစားခွဲရမှာပါ။"
      :"မေးခွန်းကို အရင်ဖတ်ပါ။ Read the following letter and write a reply based on the information in the table. ဘယ်သူ့ဆီ စာပြန်ရေးရမလဲ အရင်စဉ်းစားပါ။",[
     elements("title","မေးခွန်း","Plan before writing",90,"blue"),
     {type:"text",id:"task",cue:lesson.id==="writing-a"?"In pairs":"Read the following letter",text:lesson.id==="writing-a"?"In pairs, complete the table with examples of\ngood and bad manners for an interview.":"Read the following letter and write a reply\nbased on the information in the table.",x:70,y:170,size:"md"}],true),
    seg("အခု Brainstorm အဆင့်မှာ ကိုယ်ပိုင်အတွေးတွေ စုပါ။ Why ဆိုပြီး အကြောင်းပြချက် စဉ်းစားပါ။ ပြီးမှ Organize လုပ်ပါ။",[
     elements("brain","Brainstorm","Brainstorm",325,"blue"),{type:"arrow",id:"arr",cue:"Why",x1:310,y1:314,x2:440,y2:314,color:"ink"},
     {type:"text",id:"org",cue:"Organize",text:"Organize",x:500,y:325,size:"lg",color:"green"}]),
    seg("နောက်ဆုံး Self check လုပ်ပါ။ မေးခွန်းကို ပြည့်စုံစွာ ဖြေထားသလား။ ကိုယ်တိုင် ရေးကြည့်ပါ။", [elements("check","Self check","Self check: task · clarity · grammar",470,"blue")])
   ];
 } else {
   segments=[
    seg("ဒီလေ့ကျင့်ခန်းမှာ modal verb ကို ဘယ်လိုရွေးရမလဲ စဉ်းစားပါမယ်။ Meaning ကို အရင်ကြည့်ပါ။",[
     elements("title","လေ့ကျင့်ခန်း","Modal auxiliaries · Practice",90,"blue"),elements("meaning","Meaning","Meaning first",205)],true),
    seg("Ability လား၊ Advice လား၊ Obligation လား ဆိုတာ အခြေအနေကိုကြည့်ပြီး ခွဲပါ။ ပြီးရင် ကိုယ်တိုင်ရွေးပါ။",[
     elements("ability","Ability","Ability",325,"blue"),{type:"text",id:"advice",cue:"Advice",text:"Advice",x:380,y:325,size:"lg"},
     {type:"text",id:"obligation",cue:"Obligation",text:"Obligation",x:650,y:325,size:"lg",color:"green"}]),
    seg("ရွေးပြီးရင် Base verb သုံးထားသလား စစ်ပါ။ ကိုယ်ပိုင်အကြောင်းပြချက်နဲ့ ဖြေကြည့်ပါ။",[elements("check","Base verb","Check: modal + base verb",470,"blue")])
   ];
 }
 return {title:lesson.title,reply:"Offline visual preview — not AI-generated.",segments};
}
