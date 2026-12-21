import {randomUUID} from "node:crypto";
export class CacheUnavailable extends Error {}
export class CacheBusy extends Error {}
type Row<T>={state:"generating"|"ready";payload:T|null;approved_at:string|null};
export function durableConfigured(){return !!(process.env.SUPABASE_URL&&process.env.SUPABASE_SERVICE_ROLE_KEY)}
export class DurableCache {
 constructor(private readonly fetcher:typeof fetch=fetch){}
 private async request<T>(path:string,method="GET",body?:unknown):Promise<T>{
  const base=process.env.SUPABASE_URL?.replace(/\/$/,""),key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!base||!key)throw new CacheUnavailable("Durable Chalk cache requires server Supabase configuration.");
  let r:Response;
  try{r=await this.fetcher(base+"/rest/v1/"+path,{method,headers:{apikey:key,Authorization:"Bearer "+key,"content-type":"application/json",Prefer:"return=representation"},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(12000)})}
  catch{throw new CacheUnavailable("Durable Chalk cache connection unavailable. No new generation was started without a lease.")}
  if(!r.ok)throw new CacheUnavailable("Durable Chalk cache unavailable (HTTP "+r.status+"). Apply migration 0058 and verify server configuration.");
  return await r.json() as T;
 }
 private path(key:string){if(!/^(lesson|voice)-[a-f0-9]{64}$/.test(key))throw Error("Invalid Chalk cache key");return "native_chalk_cache?cache_key=eq."+key}
 async read<T>(key:string,check:(v:T)=>void):Promise<{value:T;approved:boolean}|null>{
  const [row]=await this.request<Row<T>[]>(this.path(key)+"&select=state,payload,approved_at");
  if(row?.state!=="ready"||!row.payload)return null;
  check(row.payload);
  return {value:row.payload,approved:!!row.approved_at};
 }
 async generate<T>(key:string,make:()=>Promise<T>,check:(v:T)=>void){
  const present=await this.read(key,check);if(present)return {...present,cache:"hit"};
  const token=randomUUID(),claimed=await this.request<boolean>("rpc/native_chalk_claim","POST",{p_key:key,p_token:token});
  if(!claimed){
   const completed=await this.read(key,check);if(completed)return {...completed,cache:"hit"};
   throw new CacheBusy("Another request is preparing this lesson/audio. Retry shortly; the same generation is shared.");
  }
  const owned=this.path(key)+"&state=eq.generating&lease_token=eq."+token;
  let value:T;
  try{value=await make();check(value)}
  catch(e){await this.request<unknown>(owned,"DELETE").catch(()=>{});throw e}
  // Failure to persist keeps the lease until expiration; never silently fall
  // back to a second paid submission, and never overwrite an approved row.
  const rows=await this.request<unknown[]>(owned,"PATCH",{state:"ready",payload:value,lease_token:null,lease_until:null});
  if(rows.length!==1)throw new CacheBusy("Generation lease expired; reload the saved lesson.");
  return {value,approved:false,cache:"miss"};
 }
 async publish(key:string,voices:string[],admin:string){
  return this.request<boolean>("rpc/native_chalk_publish","POST",{p_key:key,p_voice_keys:voices,p_admin:admin});
 }
}
