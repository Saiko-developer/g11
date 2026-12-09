export type LearningProfile={saved:number;pending:number;mastered:number;due:number;weak:{topic:string;count:number}[];reviewed:number;total:number;streak:number;hasPlan:boolean;minutes:number|null};
export const actions=["none","mistakes","revision","lessons","old","practice","exam","builder"] as const;
export type CompanionAction=typeof actions[number];
export type Reply={text:string;action:CompanionAction;source:"local"|"openrouter";model?:string};
export function localCommand(message:string,p:LearningProfile):Reply|null{
 const m=message.trim().toLowerCase().replace(/^(?:please\s+|(?:can|could|would) you\s+(?:please\s+)?)/,"").replace(/\s+(?:please|for me)[.!? ]*$/,"").replace(/\?$/,""),my=/[\u1000-\u109f]/.test(m);
 const result=(en:string,mm:string,action:CompanionAction="none"):Reply=>({text:my?mm:en,action,source:"local"});
 const nav=navigationIntent(message);if(nav)return result("Opening the requested page.","တောင်းဆိုထားတဲ့ စာမျက်နှာကို ဖွင့်ပေးပါမယ်။",nav);
 if(/^(?:hi|hello|hey|မင်္ဂလာပါ)[.! ]*$/.test(m))return result("Hello! I can help you plan today's English study.","မင်္ဂလာပါ။ ဒီနေ့ အင်္ဂလိပ်စာ လေ့လာဖို့ ကူညီပေးနိုင်ပါတယ်။");
 if(/^(?:open|show|review|practise|practice)(?: my| the)? mistakes[.! ]*$/.test(m)||/^(?:အမှား|မှားခဲ့တဲ့မေးခွန်း)(?:တွေ|များ)?(?:ကို)?\s*(?:ပြ|ဖွင့်|လေ့ကျင့်)(?:ပေးပါ)?[။ ]*$/.test(m))return result("Open your saved questions and review them.","မှတ်ထားတဲ့ မေးခွန်းတွေကို ပြန်လေ့ကျင့်ကြရအောင်။","mistakes");
 if(/^(?:open|show|continue|start)(?: my| today's| the)? revision(?: plan)?[.! ]*$/.test(m))return result("Open today's revision plan.","ဒီနေ့ ပြန်လည်လေ့လာမှုအစီအစဉ်ကို ဖွင့်ကြရအောင်။","revision");
 if(/^(?:open|show)(?: my| the)? (?:exam results|exam history|exam papers)[.! ]*$/.test(m))return result("Open your AI Exam page and expand My Exam Papers.","AI Exam စာမျက်နှာမှာ My Exam Papers ကို ဖွင့်ကြည့်ပါ။","exam");
 if(/^(?:create|build|prepare|open)(?: a| an| my| the)? exam(?: builder)?[.! ]*$/.test(m))return result("Open Exam Builder. Choose the sections before generating a paper.","Exam Builder ဖွင့်ပြီး မေးခွန်းပိုင်းတွေ ရွေးနိုင်ပါတယ်။","builder");
 if(/^(?:open|show)(?: the| my)? (?:old questions?|past papers?)[.! ]*$/.test(m)||/^မေးခွန်းဟောင်း(?:တွေ|များ)?\s*(?:ကို)?\s*(?:ဖွင့်|ပြ)(?:ပေးပါ|ပေး|ပါ)?[။ ]*$/.test(m))return result("Opening Old Questions.","မေးခွန်းဟောင်းတွေ ဖွင့်ပေးနေပါတယ်။","old");
 if(/^(?:open|show)(?: the| my)? lessons[.! ]*$/.test(m))return result("Open your Grade 12 lessons.","Grade 12 သင်ခန်းစာတွေ ဖွင့်ကြည့်ပါ။","lessons");
 if(/^(?:show|analyze|analyse|check)(?: me)?(?: my| the)? (?:progress|weaknesses|learning progress)[.! ]*$/.test(m)||/^how am i doing\??$/.test(m)){
 const w=p.weak.map(x=>x.topic+" ("+x.count+")").join(", ");
 return result(p.saved? `Your notebook has ${p.pending} questions to review and ${p.mastered} mastered.${w?" Priority topics: "+w+".":""} Today's revision: ${p.hasPlan?p.reviewed+"/"+p.total+" reviewed":"not created yet"}.`:"No mistakes are recorded yet. Start practice to build your learning profile.",p.saved?`ပြန်လေ့ကျင့်ရန် ${p.pending} ခု၊ ကျွမ်းကျင်ပြီး ${p.mastered} ခု ရှိပါတယ်။ ${w?"ဦးစားပေးရန် "+w+"။":""} ဒီနေ့ ပြန်လည်လေ့လာမှု ${p.hasPlan?p.reviewed+"/"+p.total:"မစရသေးပါ"}။`:"မှတ်ထားတဲ့ အမှား မရှိသေးပါ။ လေ့ကျင့်ခန်းတွေ စတင်ဖြေကြည့်ပါ။");
 }
 if(/^(?:what should i study today\??|prepare today's revision|recommend a study plan)[.! ]*$/.test(m)||/^ဒီနေ့ ဘာစာလေ့လာရမလဲ[။? ]*$/.test(m)){const topic=p.weak[0]?.topic;return result(topic?`Start with ${topic}, then review the other due questions.`:"Start with a mixed Grade 12 revision plan.",topic?`${topic} ကို အရင်ပြန်လေ့ကျင့်ပြီး ကျန်မေးခွန်းတွေ ဆက်လုပ်ပါ။`:"Grade 12 အစုံ ပြန်လေ့ကျင့်ကြရအောင်။");}
 return null;
}

// Explicit navigation commands only. Match mixed English/Myanmar utterances before AI inference.
export function navigationIntent(raw:string):CompanionAction|null{
 const m=raw.normalize("NFC").toLowerCase().replace(/[။၊.!?]/g," ").replace(/\s+/g," ").trim();
 const command=/\b(?:open|show|go to|navigate to)\b|ဖွင့်|သွားပေး|ပြပေး/u.test(m);
 if(!command||/\b(?:don't|do not|not|how to|how do i|what is)\b|မဖွင့်|မသွား/u.test(m))return null;
 const candidates:CompanionAction[]=[];
 if(/\b(?:old questions?|past papers?)\b|မေးခွန်းဟောင်း/u.test(m))candidates.push("old");
 if(/\b(?:mistake notebook|my mistakes|saved mistakes)\b|အမှားမှတ်စု/u.test(m))candidates.push("mistakes");
 if(/\b(?:revision plan|today's revision)\b|ပြန်လည်လေ့လာမှုအစီအစဉ်/u.test(m))candidates.push("revision");
 if(/\b(?:exam builder)\b/u.test(m))candidates.push("builder");
 if(/\b(?:ai exam|exam results|exam history|exam papers)\b/u.test(m))candidates.push("exam");
 if(/\b(?:practice page|practice hub)\b/u.test(m))candidates.push("practice");
 if(/\b(?:lessons page|all lessons|my lessons)\b/u.test(m))candidates.push("lessons");
 return candidates.length===1?candidates[0]:null;
}
