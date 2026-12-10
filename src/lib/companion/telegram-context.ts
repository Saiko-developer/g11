type Turn={role:"user"|"assistant";content:string};
type Context={expires:number;history:Turn[];command?:string;reference?:ReturnType<typeof import("./telegram-intent").textbookReference>};
const cache=new Map<string,Context>();
const TTL=30*60000;
export function contextFor(key:string,now=Date.now()){for(const [k,v] of cache)if(v.expires<=now)cache.delete(k);return cache.get(key);}
export function clearContext(key:string){cache.delete(key);}
export function rememberTurn(key:string,user:string,assistant:string,command?:string,reference?:Context["reference"],now=Date.now()){
 const prior=contextFor(key,now);if(cache.size>=500&&!cache.has(key)){const first=cache.keys().next().value;if(first)cache.delete(first);}
 cache.set(key,{expires:now+TTL,history:[...(prior?.history??[]),{role:"user" as const,content:user.slice(0,1000)},{role:"assistant" as const,content:assistant.slice(0,1500)}].slice(-10),command,reference});
}
export function followupCommand(raw:string,previous?:string){const s=raw.toLowerCase().replace(/[။၊.!?]/g," ").replace(/\s+/g," ").trim();if(!/^(?:(?:ok|okay|yes|sure)[, ]*)?(?:give me(?: that| it)?|show me(?: that| it)?|please do|do it|go ahead|ပေးပါ|ပြပေးပါ|လုပ်ပေးပါ|ဟုတ်ကဲ့ ပေးပါ)$/u.test(s))return null;return previous&&["/today","/progress","/weekly","/exam","/old"].includes(previous)?previous:null;}
