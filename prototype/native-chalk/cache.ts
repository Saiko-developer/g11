import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
const jobs=new Map<string,Promise<unknown>>();
async function save(cacheDir:string,key:string,value:unknown) {
 await mkdir(cacheDir,{recursive:true,mode:0o700});
 const target=join(cacheDir,key+".json"), temp=target+"."+randomUUID()+".tmp";
 await writeFile(temp,JSON.stringify(value),{mode:0o600});await rename(temp,target);
}
export async function readCached<T>(cacheDir:string,key:string,check:(v:T)=>void=()=>{}):Promise<T|null>{
 try{const value=JSON.parse(await readFile(join(cacheDir,key+".json"),"utf8")) as T;check(value);return value}catch{return null}
}
export async function cached<T>(cacheDir:string,key:string,generate:()=>Promise<T>,check:(v:T)=>void=()=>{},previousKeys:string[]=[]):Promise<{value:T;cache:"hit"|"shared"|"miss"}>{
 for(const candidate of [key,...previousKeys]){
  try{const value=JSON.parse(await readFile(join(cacheDir,candidate+".json"),"utf8")) as T;check(value);return {value,cache:"hit"}}catch{}
 }
 const jobKey=join(cacheDir,key);
 const active=jobs.get(jobKey);if(active)return {value:await active as T,cache:"shared"};
 if(jobs.size>=4)throw Error("Pilot busy; retry shortly");
 const job=(async()=>{const value=await generate();check(value);await save(cacheDir,key,value);return value})();
 jobs.set(jobKey,job);try{return {value:await job,cache:"miss"}}finally{jobs.delete(jobKey)}
}
