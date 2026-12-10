export type TelegramIntent={command:string;time?:string};
const digit=(s:string)=>s.replace(/[၀-၉]/g,c=>String("၀၁၂၃၄၅၆၇၈၉".indexOf(c)));
export function telegramIntent(raw:string):TelegramIntent|null{
 const s=digit(raw.normalize("NFC")).toLowerCase().replace(/[။၊!?]/g," ").replace(/\s+/g," ").trim();
 if(!s||s.startsWith("/")||/\b(?:if|hypothetically|how to|what does|what is a|don't|do not)\b|ဆိုရင်|ဆိုတာဘာ|ဥပမာ/u.test(s))return null;
 const reminder=/\b(?:remind|reminder|reminders)\b|သတိပေး/u.test(s),weekly=/\b(?:weekly|this week|last week|seven days|7 days|every week)\b|ဒီတစ်ပတ်|ဒီအပတ်|တစ်ပတ်စာ|အပတ်စဉ်|တစ်ပတ်တိုင်း|အပတ်တိုင်း|7 ရက်စာ/u.test(s);
 const disable=/\b(?:stop|disable|turn off|cancel|unsubscribe)\b|မပို့|မပေး|မလုပ်|မလို|ရပ်|ပိတ်|ဖြုတ်/u.test(s);
 const enable=/\b(?:enable|turn on|subscribe|send me|remind me|every day|daily|every week)\b|နေ့တိုင်း|နေ့စဉ်|အပတ်တိုင်း|အပတ်စဉ်|တစ်ပတ်တိုင်း|ပို့ပေး|သတိပေးပါ|သတိပေးပေး/u.test(s);
 const automatic=/\b(?:every week|automatic|automatically|subscribe|enable|disable|turn on|turn off|stop|cancel)\b|အပတ်စဉ်|အပတ်တိုင်း|တစ်ပတ်တိုင်း|အလိုအလျောက်/u.test(s);
 if(weekly&&automatic&&disable)return {command:"/weekly_off"};
 if(reminder&&disable)return {command:"/remind_off"};
 if(reminder&&enable){
  const english=s.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/),mm=s.match(/(မနက်|နံနက်|နေ့လယ်|မွန်းလွဲ|ညနေ|ည)\s*(\d{1,2})\s*(?:နာရီ)(?:\s*(\d{1,2})\s*မိနစ်)?/u),clock=s.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  let h:number|undefined,m=0;if(english){h=Number(english[1]);m=Number(english[2]??0);if(h<1||h>12||m>59)return {command:"/reminder_time_help"};h=h%12+(english[3]==="pm"?12:0);}else if(mm){h=Number(mm[2]);m=Number(mm[3]??0);if(h<1||h>12||m>59)return {command:"/reminder_time_help"};h=h%12+(/^(ည|ညနေ|နေ့လယ်|မွန်းလွဲ)$/.test(mm[1])?12:0);}else if(clock){h=Number(clock[1]);m=Number(clock[2]);}else if(/\d|နာရီ|နာရီခွဲ/u.test(s))return {command:"/reminder_time_help"};
  return {command:"/remind_on",...(h===undefined?{}:{time:String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")})};
 }
 if(weekly&&automatic&&enable)return {command:"/weekly_on"};
 if(weekly&&/\b(?:report|progress|study|learning|how|review)\b|စာလုပ်|လေ့လာ|တိုးတက်|အစီရင်ခံ|သုံးသပ်|ဘယ်လို/u.test(s))return {command:"/weekly"};
 if(/\b(?:exam countdown|days (?:left|until|to) (?:my |the )?exam|how long until (?:my |the )?exam)\b|စာမေးပွဲ.{0,30}(?:ဘယ်နှရက်|ဘယ်လောက်|ရက်ကျန်|ရက်လို)|(?:ဘယ်နှရက်|ဘယ်လောက်).{0,30}စာမေးပွဲ/u.test(s))return {command:"/exam"};
 if(/\b(?:my (?:weaknesses|weak points|progress|mistakes)|weakness analysis|how am i doing)\b|အားနည်းချက်|ငါ့.{0,12}တိုးတက်မှု|ကျွန်တော်.{0,12}တိုးတက်မှု|အမှားမှတ်စု/u.test(s))return {command:"/progress"};
 if(/\b(?:today'?s? (?:study|revision|learning) plan|what should i (?:study|do|learn|practice) today|study plan for today|what to (?:study|do|learn) today)\b|(?:ဒီနေ့|ယနေ့).{0,30}(?:ဘာစာ|ဘာလေ့လာ|ဘာလုပ်ရ|စာလုပ်|အစီအစဉ်|study plan|revision)/u.test(s))return {command:"/today"};
 if(/^(?:(?:please |ok(?:ay)?[, ]+)?(?:give me |show me |make me |create |prepare |i (?:want|need) )?(?:a |my |the )?(?:study|revision|learning) plan(?: please)?[. ]*|(?:give me|make me) (?:a |the )?plan[. ]*|စာလေ့လာမှုအစီအစဉ်(?: ပေးပါ)?|စာလုပ်ဖို့ အစီအစဉ်(?: ပေးပါ)?)$/u.test(s))return {command:"/today"};
 if(/\b(?:past papers?|old questions?)\b|မေးခွန်းဟောင်း/u.test(s)){if(/\b(?:open|practice|practise|show|find|link)\b|ဖွင့်|လေ့ကျင့်ချင်|ကြည့်ချင်|ပြပေး/u.test(s)&&!/\b(?:unit|section|question \d|20\d\d)\b/u.test(s))return {command:"/old"};}
 if(/^(?:help|what can you do|how can you help|ဘာလုပ်ပေးနိုင်လဲ|ဘာတွေမေးလို့ရလဲ)$/u.test(s))return {command:"/help"};
 return null;
}
export function textbookReference(raw:string){const s=digit(raw.toLowerCase());const grade=s.match(/\bgrade\s*(10|11|12)\b|အတန်း\s*(10|11|12)/u),unit=s.match(/\bunit\s*(1[0-2]|[1-9])\b|အခန်း\s*(1[0-2]|[1-9])/u);if(!unit)return null;const skill=s.match(/\b(reading|grammar|vocabulary|writing|listening|speaking)\b/);const para=s.match(/\bparagraph\s*(\d+)|\b(first|second|third)\s+paragraph/);const exercise=s.match(/\bexercise\s*([a-z])(?:\s*(?:question|no\.?)?\s*(\d+))?/);const number=para?Number(para[1]??({first:1,second:2,third:3} as Record<string,number>)[para[2]]):exercise?.[2]?Number(exercise[2]):undefined;return {grade:Number(grade?.[1]??grade?.[2]??12),unit:Number(unit[1]??unit[2]),skill:skill?.[1]??(para?"reading":undefined),scope:para?"paragraph":exercise?"exercise":"lesson",...(number?{number}:{}),...(exercise?{exercise:exercise[1].toUpperCase()}:{})};}
