import { useEffect } from "react";
import { lessonSkills } from "@/lib/lessonCompletion";

const CACHE="academy-textbook-pages-v1";
export const textbookPaths=()=>[
 "/", "/grade-11", "/grade-12", "/progress", "/exam-builder",
 ...Array.from({length:12},(_,i)=>i+1).flatMap(unit=>lessonSkills.flatMap(skill=>[
 "/practice/"+unit+"/"+skill,
 "/grade-11/"+unit+"/"+skill,
 "/grade-12?area=units&skill="+skill+"&unit="+unit,
 ])),
 ...[1,2,3,4].flatMap(n=>["/grade-12?poem="+n,"/grade-12?review="+n]),
];

let running:Promise<void>|undefined;
export function prepareOfflineTextbooks(){
 if(running)return running;
 if(!navigator.onLine||!navigator.serviceWorker?.controller||!("caches" in window))return Promise.resolve();
 running=(async()=>{
  const cache=await caches.open(CACHE);
  for(const path of textbookPaths()){
   if(!navigator.onLine||!navigator.serviceWorker.controller)break;
   const url=new URL(path,location.origin);
   url.searchParams.sort();
   if(await cache.match(url))continue;
   try{
    const response=await fetch(url,{credentials:"omit",headers:{Accept:"text/html"},signal:AbortSignal.timeout(20000)});
    if(!response.ok||!response.headers.get("content-type")?.includes("text/html")||response.redirected)continue;
    const html=await response.clone().text();
    if(!html.includes("</html>")||!html.includes("/assets/"))continue;
    await cache.put(url,response);
   }catch{/* Retry missing pages on reconnect or next visit. */}
   await new Promise(resolve=>setTimeout(resolve,250));
  }
 })().catch(error=>console.warn("Offline textbook preparation failed",error)).finally(()=>{running=undefined;});
 return running;
}

/** No download button: prepare public textbook pages after worker activation. */
export function OfflineTextbookPreparation(){
 useEffect(()=>{
  if(!("serviceWorker" in navigator))return;
  let stopped=false;
  const prepare=()=>{if(!stopped)void prepareOfflineTextbooks();};
  const timer=window.setTimeout(prepare,2000);
  navigator.serviceWorker.addEventListener("controllerchange",prepare);
  window.addEventListener("online",prepare);
  return()=>{stopped=true;clearTimeout(timer);navigator.serviceWorker.removeEventListener("controllerchange",prepare);window.removeEventListener("online",prepare);};
 },[]);
 return null;
}
