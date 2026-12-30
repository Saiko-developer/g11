// Only retry an explicit shared-lease response, never replay a provider error
// or an ambiguous network failure. The next request reads the same durable row.
export async function pilotFetch(action:string,body:unknown,stillCurrent=()=>true,signal?:AbortSignal){
 const deadline=Date.now()+90000;
 while(true){
  if(!stillCurrent()||signal?.aborted)throw Error("Lesson changed");
  const response=await fetch("/api/native-chalk?action="+action,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body),signal});
  if(response.status!==429)return response;
  const data=await response.clone().json().catch(()=>null);
  if(data?.code!=="generation_in_progress"||Date.now()>=deadline)return response;
  await new Promise(r=>setTimeout(r,4000));
 }
}
