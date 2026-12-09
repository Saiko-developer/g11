import type {TopicItem} from "@/lib/past-papers/topic-bank";
export type StudyCommand={kind:"lesson";unit:number;skill:"grammar"|"reading"|"vocabulary"|"writing"|"listening"|"speaking"}|{kind:"grammar";unit?:number;count:number}|{kind:"revision";minutes:15|30|60};
export function parseStudyCommand(raw:string):StudyCommand|null{
 const m=raw.trim().toLowerCase().replace(/[၀-၉]/g,d=>String("၀၁၂၃၄၅၆၇၈၉".indexOf(d))).replace(/^(?:please\s+|(?:can|could|would) you\s+(?:please\s+)?)/,"").replace(/\s+(?:please|for me)[.!? ]*$/,"").replace(/[.!?။ ]+$/,"");
 const unit="(1[0-2]|[1-9])";
 const grammar=new RegExp("^(?:open unit "+unit+" grammar and (?:give me |start |practi[cs]e )?|(?:start|practi[cs]e|give me) (?:unit "+unit+" )?(?:grammar )?)([1-9]|1[0-9]|20)(?: grammar)? questions(?: from unit "+unit+")?$").exec(m);
 if(grammar){const u=grammar[1]??grammar[2]??grammar[4];return {kind:"grammar",unit:u?Number(u):undefined,count:Number(grammar[3])};}
 const mm=/^unit\s*(1[0-2]|[1-9])\s*grammar\s*(?:ကို)?\s*(?:ဖွင့်ပြီး\s*)?မေးခွန်း\s*([1-9]|1[0-9]|20)\s*ခု\s*(?:လေ့ကျင့်|လုပ်|ပေး)(?:ပေးပါ|ပါ)?$/.exec(m);
 if(mm)return {kind:"grammar",unit:Number(mm[1]),count:Number(mm[2])};
 const lesson=/^(?:open|show|teach me|go to) unit (1[0-2]|[1-9]) (grammar|reading|vocabulary|writing|listening|speaking)$/.exec(m);
 const burmese=/^unit\s*(1[0-2]|[1-9])\s*(grammar|reading|vocabulary|writing|listening|speaking)\s*(?:ကို)?\s*(?:ဖွင့်|ပြ)(?:ပေးပါ|ပါ)?$/.exec(m);
 const match=lesson??burmese;if(match)return {kind:"lesson",unit:Number(match[1]),skill:match[2] as Extract<StudyCommand,{kind:"lesson"}>["skill"]};
 const revision=/^(?:create|prepare|make|start)(?: me)?(?: a)? (15|30|60)[ -]minute(?:s)? revision(?: plan)?$/.exec(m)??/^i have (?:only )?(15|30|60) minutes(?: today)?$/.exec(m)??/^(15|30|60)\s*မိနစ်\s*(?:စာ)?\s*(?:revision plan|ပြန်လေ့လာမှုအစီအစဉ်)\s*(?:လုပ်|ပြင်ဆင်)(?:ပေးပါ|ပါ)?$/.exec(m);
 if(revision)return {kind:"revision",minutes:Number(revision[1]) as 15|30|60};
 return null;
}
export function grammarPool(bank:TopicItem[],unit?:number){return bank.filter(q=>q.category==="grammar"&&(!unit||q.id.startsWith("source-v2:12:"+unit+":")));}
