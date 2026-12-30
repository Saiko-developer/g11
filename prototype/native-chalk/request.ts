// Continue only explicit durable progress / shared leases. Never replay a
// provider failure or an ambiguous network failure automatically.
type GenerationProgress={completed:number;total:number;next?:string};
export async function pilotFetch(action:string,body:unknown,stillCurrent=()=>true,signal?:AbortSignal,onProgress?:(p:GenerationProgress)=>void){
 const deadline=Date.now()+(action==="lesson"?10*60_000:90_000);
 let lastProgress=-1;
 while(true){
  if(!stillCurrent()||signal?.aborted)throw Error("Lesson changed");
  const response=await fetch("/api/native-chalk?action="+action,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body),signal});
  if(response.status!==429&&response.status!==202)return response;
  const data=await response.clone().json().catch(()=>null);
  if(Date.now()>=deadline)throw Error(action==="lesson"?"Preparation paused. Completed steps are saved; Start lesson to resume.":"Audio preparation is still in progress. Retry playback shortly.");
  if(response.status===202&&action==="lesson"&&data?.code==="generation_progress"){
   if(!Number.isInteger(data.completed)||!Number.isInteger(data.total)||data.total<1||data.total>6||data.completed<1||data.completed>=data.total||data.completed<=lastProgress)throw Error("Invalid generation progress");
   lastProgress=data.completed;onProgress?.({completed:data.completed,total:data.total,next:typeof data.next==="string"?data.next:undefined});
   continue;
  }
  if(response.status!==429||data?.code!=="generation_in_progress")return response;
  await new Promise(r=>setTimeout(r,4000));
 }
}
