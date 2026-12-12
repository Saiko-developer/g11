import {useState} from "react";
import {Button} from "@/components/ui/button";
import {useOnline} from "@/components/Offline";
import {lessonSkills} from "@/lib/lessonCompletion";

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

export function OfflineTextbookDownload(){
 const online=useOnline();
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState("");
 async function download(){
  if(busy||!navigator.onLine)return;
  setBusy(true);
  try{
   if(!("serviceWorker" in navigator)||!navigator.serviceWorker.controller)throw Error("Offline worker is not active. Reopen the published application online first.");
   const cache=await caches.open(CACHE);
   const paths=textbookPaths();
   let completed=0;
   const failed:string[]=[];
   for(const path of paths){
    try{
     const url=new URL(path,location.origin);
     url.searchParams.sort();
     const response=await fetch(url,{credentials:"omit",cache:"reload",headers:{Accept:"text/html"}});
     if(!response.ok||!response.headers.get("content-type")?.includes("text/html")||response.redirected)throw Error("Page unavailable");
     const html=await response.clone().text();
     if(!html.includes("</html>")||!html.includes("/assets/"))throw Error("Incomplete page");
     await cache.put(url,response);
     completed++;
    }catch{failed.push(path);}
    setStatus(completed+" / "+paths.length+" textbook and library pages downloaded");
   }
   setStatus(failed.length?completed+" / "+paths.length+" pages saved. "+failed.length+" failed; retry online.":"All "+completed+" textbook and library pages saved on this device. AI generation and streamed media still require internet.");
  }catch(error){setStatus(error instanceof Error?error.message:"Download failed.");}
  finally{setBusy(false);}
 }
 return <section className="my-4 rounded-xl border bg-card p-4 space-y-2">
 <h2 className="font-semibold">Offline textbooks — Grades 10–12</h2>
 <p className="text-sm text-muted-foreground">Download all textbook pages before studying without internet. Uses device storage and a one-time network download.</p>
 <Button disabled={!online||busy} onClick={()=>void download()}>{busy?"Downloading textbooks…":"Download all textbooks"}</Button>
 {status&&<p role="status" className="text-sm">{status}</p>}
 </section>;
}
