import {requireUser} from "@/lib/api-guard.server";
import {supabaseAdmin} from "@/integrations/supabase/client.server";
import type {SupabaseClient} from "@supabase/supabase-js";
import {createHash,timingSafeEqual,randomBytes} from "node:crypto";
import {askFreeCompanion} from "./companion-brain.server";
import type {LearningProfile} from "./companion";
import {ensureStudyPlan,studyDate} from "@/lib/past-papers/study-scheduler.server";
import {daysUntil} from "@/lib/past-papers/study-automation";
const db=supabaseAdmin as unknown as SupabaseClient;
const digest=(x:string)=>createHash("sha256").update(x).digest("hex");
const json=(x:unknown,status=200)=>new Response(JSON.stringify(x),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const date=()=>studyDate();
async function telegram(method:string,payload:unknown){const token=process.env.TELEGRAM_BOT_TOKEN?.trim();if(!token)throw Error("BOT_CONFIG");const res=await fetch("https://api.telegram.org/bot"+token+"/"+method,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});const out=await res.json();if(!res.ok||!out.ok)throw Error("TELEGRAM_API");return out.result;}
async function send(chat:number,text:string){await telegram("sendMessage",{chat_id:chat,text:text.slice(0,3500)});}
export async function telegramAccount(request:Request){
 if(request.method!=="POST"||request.headers.get("origin")!==new URL(request.url).origin)return json({error:"Forbidden"},403);
 const auth=await requireUser(request,{enforceAccountStatus:true,reportServiceErrors:true});if(auth instanceof Response)return auth;
 const action=new URL(request.url).searchParams.get("action");
 if(action==="status"){const {data,error}=await db.from("grade12_telegram_links").select("linked_at").eq("user_id",auth.userId).maybeSingle();return error?json({error:"Database unavailable"},503):json({linked:!!data});}
 if(action==="unlink"){const results=await Promise.all([db.from("grade12_telegram_links").delete().eq("user_id",auth.userId),db.from("grade12_telegram_codes").delete().eq("user_id",auth.userId)]);return results.some(x=>x.error)?json({error:"Unlink failed"},503):json({linked:false});}
 if(action==="code"){const code=randomBytes(24).toString("hex");const {error}=await db.from("grade12_telegram_codes").upsert({user_id:auth.userId,digest:digest(code),expires_at:new Date(Date.now()+5*60000).toISOString()});return error?json({error:"Database unavailable"},503):json({command:"/link "+code});}
 return json({error:"Unknown action"},400);
}
export async function telegramWebhook(request:Request){
 if(request.method!=="POST")return json({},405);
 const secret=process.env.TELEGRAM_WEBHOOK_SECRET?.trim();const received=request.headers.get("x-telegram-bot-api-secret-token")??"";
 if(!secret||!timingSafeEqual(Buffer.from(digest(secret)),Buffer.from(digest(received))))return json({},403);
 const raw=await request.text();if(raw.length>100000)return json({},413);let update:any;try{update=JSON.parse(raw);}catch{return json({},400);}
 const m=update.message,chat=m?.chat?.id;if(!Number.isSafeInteger(update.update_id)||!Number.isSafeInteger(chat)||m.chat.type!=="private"||m.from?.id!==chat)return json({ok:true});
 const {error:claim}=await db.from("grade12_telegram_updates").insert({update_id:update.update_id});if(claim)return claim.code==="23505"?json({ok:true}):json({},503);
 const text=typeof m.text==="string"?m.text.trim().slice(0,1500):"";
 try{
 if(/^\/start(?:\s|$)/.test(text)){await send(chat,"မင်္ဂလာပါ။ Saya Owl Academy မှ ကြိုဆိုပါတယ်။ Website ရဲ့ Revision Plan → Telegram မှာ Link code ရယူပြီး ဒီမှာ ပို့ပါ။");return json({ok:true});}
 if(/^\/link\s+[a-f0-9]{48}$/.test(text)){const {data,error}=await db.rpc("claim_grade12_telegram_code",{p_digest:digest(text.split(/\s+/)[1]),p_chat:chat});await send(chat,!error&&data===true?"အကောင့် ချိတ်ဆက်ပြီးပါပြီ။ /help ကို နှိပ်ကြည့်ပါ။":"Link code မမှန်ပါ သို့မဟုတ် သက်တမ်းကုန်ပါပြီ။ Website မှ code အသစ်ယူပါ။");return json({ok:true});}
 const {data:link,error}=await db.from("grade12_telegram_links").select("user_id").eq("chat_id",chat).maybeSingle();if(error)throw Error("DB");if(!link){await send(chat,"Website မှာ အကောင့် အရင်ချိတ်ဆက်ပါ။");return json({ok:true});}
 if(text==="/unlink"){const {error}=await db.from("grade12_telegram_links").delete().eq("chat_id",chat);if(error)throw Error("DB");await send(chat,"အကောင့် ချိတ်ဆက်မှု ဖြုတ်ပြီးပါပြီ။");return json({ok:true});}
 // Admin pilot: do not disclose learning records or use AI until active access is verified.
 const {data:account,error:accessError}=await db.auth.admin.getUserById(link.user_id);if(accessError||!account.user||account.user.banned_until&&Date.parse(account.user.banned_until)>Date.now()){await send(chat,"အကောင့် အသုံးပြု၍ မရသေးပါ။");return json({ok:true});}
 if(text==="/help"){await send(chat,"/today — ဒီနေ့ study plan\n/progress — Mistake Notebook\n/exam — Exam countdown\n/unlink — အကောင့်ဖြုတ်ရန်\nအင်္ဂလိပ်စာ မေးခွန်းကို စာဖြင့်လည်း မေးနိုင်ပါတယ်။");return json({ok:true});}
 const {data:settings}=await db.from("grade12_study_settings").select("exam_date,minutes").eq("user_id",link.user_id).maybeSingle();
 if(text==="/exam"){const n=daysUntil(date(),settings?.exam_date??"");await send(chat,n===null?"Website မှာ စာမေးပွဲရက် သတ်မှတ်ပါ။":n<0?"သတ်မှတ်ထားသော စာမေးပွဲရက် ကျော်လွန်သွားပါပြီ။":"စာမေးပွဲအတွက် "+n+" ရက် ကျန်ပါတယ်။");return json({ok:true});}
 const {data:job}=await db.from("grade12_study_jobs").select("plan").eq("user_id",link.user_id).eq("study_date",date()).maybeSingle();
 if(text==="/today"){const plan=await ensureStudyPlan(db,link.user_id);await send(chat,"ဒီနေ့ "+plan.minutes+" မိနစ် Study Plan\n"+plan.tasks.map(t=>t.title+" — "+t.items.length+" questions ("+t.minutes+" min)").join("\n")+"\n\nWebsite: https://speaking-sprout-studio.lovable.app/grade-12?area=revision");return json({ok:true});}
 const {data:rows,error:readError}=await db.from("grade12_mistakes").select("entry").eq("user_id",link.user_id).limit(500);if(readError)throw Error("DB");const entries=(rows??[]).map(r=>r.entry);const pending=entries.filter(e=>!e.mastered);const weak=new Map<string,number>();for(const e of pending){const t=e.question?.topic;if(typeof t==="string")weak.set(t,(weak.get(t)??0)+1);}
 const profile:LearningProfile={saved:entries.length,pending:pending.length,mastered:entries.length-pending.length,due:entries.filter(e=>!e.mastered||Date.now()-e.updatedAt>=259200000).length,weak:[...weak].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([topic,count])=>({topic,count})),reviewed:0,total:0,streak:0,hasPlan:!!job,minutes:job?.plan?.minutes??null};
 if(text==="/progress"){await send(chat,"Mistake Notebook (up to 500 records)\nပြန်လေ့ကျင့်ရန် "+profile.pending+"\nကျွမ်းကျင်ပြီး "+profile.mastered+"\n"+profile.weak.map(w=>w.topic+": "+w.count).join("\n"));return json({ok:true});}
 if(!text){await send(chat,"လောလောဆယ် စာဖြင့်သာ မေးနိုင်ပါတယ်။ Voice message မရသေးပါ။");return json({ok:true});}
 if(text.startsWith("/")){await send(chat,"/help ကို အသုံးပြုပါ။");return json({ok:true});}
 const ai=await askFreeCompanion({message:text,profile,history:[]});const reply=ai.reply as {text?:unknown};await send(chat,typeof reply.text==="string"?reply.text:"အဖြေမရသေးပါ။ ပြန်စမ်းကြည့်ပါ။");
 }catch{try{await send(chat,"ဝန်ဆောင်မှု ယာယီမရသေးပါ။ နောက်တစ်ကြိမ် ပြန်စမ်းပါ။");}catch{}}
 return json({ok:true});
}
