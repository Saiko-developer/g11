import {createHash,createHmac,timingSafeEqual} from "node:crypto";
const digest=(text:string)=>createHash("sha256").update(text).digest("hex");
const secret=()=>[process.env.NATIVE_CHALK_SIGNING_KEY,process.env.TUTOR_VOX_SIGNING_KEY,process.env.SUPABASE_SERVICE_ROLE_KEY].find(k=>typeof k==="string"&&k.trim().length>=32);
const sign=(payload:string,key:string)=>createHmac("sha256",key).update("saya-native-chalk-voice-v1:"+payload).digest("base64url");
export function issueVoiceTicket(owner:string,clipId:string,texts:string[],shared:boolean,now=Date.now()){
 const key=secret();if(!key)return undefined;
 const payload=Buffer.from(JSON.stringify({owner,clipId,hashes:texts.map(digest),shared,exp:now+2*60*60*1000})).toString("base64url");
 return payload+"."+sign(payload,key);
}
export function checkVoiceTicket(ticket:unknown,owner:string,text:string,now=Date.now()):{shared:boolean}|null{
 const key=secret();if(!key||typeof ticket!=="string"||ticket.length>3000)return null;
 const [payload,sig,...rest]=ticket.split(".");
 if(!payload||!sig||rest.length||!/^[\w-]+$/.test(payload)||!/^[\w-]{43}$/.test(sig))return null;
 const expected=sign(payload,key);
 if(!timingSafeEqual(Buffer.from(sig),Buffer.from(expected)))return null;
 try{
  const v=JSON.parse(Buffer.from(payload,"base64url").toString("utf8"));
  if(v.owner!==owner||typeof v.exp!=="number"||v.exp<=now||typeof v.shared!=="boolean"||!Array.isArray(v.hashes)||!v.hashes.includes(digest(text)))return null;
  return {shared:v.shared};
 }catch{return null}
}
