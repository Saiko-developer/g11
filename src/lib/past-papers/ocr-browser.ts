import {encodeBytes,type PreparedPage} from "./pdf-browser";
type Worker={recognize(image:string):Promise<{data:{text:string;confidence:number}}>;terminate():Promise<unknown>};
type Tesseract={createWorker(lang:string,oem:number,options:{workerPath:string;corePath:string;langPath:string;logger:(m:{status:string;progress:number})=>void}):Promise<Worker>};
const version="6.0.1";
let modulePromise:Promise<Tesseract>|undefined;
function load():Promise<Tesseract>{
 if(modulePromise)return modulePromise;
 modulePromise=new Promise<Tesseract>((resolve,reject)=>{
  const w=window as unknown as {Tesseract?:Tesseract};
  if(w.Tesseract){resolve(w.Tesseract);return;}
  const script=document.createElement("script");script.src="https://cdn.jsdelivr.net/npm/tesseract.js@"+version+"/dist/tesseract.min.js";
  script.onload=()=>w.Tesseract?resolve(w.Tesseract):reject(Error("OCR library unavailable."));
  script.onerror=()=>{script.remove();reject(Error("OCR library failed to load. Check network connection."));};
  document.head.appendChild(script);
 }).catch(e=>{modulePromise=undefined;throw e;});
 return modulePromise;
}
export type ReviewedPage=PreparedPage&{text:string;confidence:number|null;error?:string};
export async function recognizePages(pages:PreparedPage[],onProgress:(message:string)=>void):Promise<ReviewedPage[]>{
 const results:ReviewedPage[]=[];let worker:Worker|undefined;let active=0;
 try{
  if(pages.some(p=>p.mime!=="text/plain")){
   onProgress("Loading local English OCR engine…");
   const lib=await load();
   worker=await lib.createWorker("eng",1,{workerPath:"https://cdn.jsdelivr.net/npm/tesseract.js@"+version+"/dist/worker.min.js",corePath:"https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0",langPath:"https://tessdata.projectnaptha.com/4.0.0_fast",logger:m=>onProgress("OCR page "+active+" · "+m.status+" "+Math.round(m.progress*100)+"%")});
  }
  for(const p of pages){
   active=p.number;
   if(p.mime==="text/plain"){results.push({...p,text:new TextDecoder().decode(Uint8Array.from(atob(p.base64),c=>c.charCodeAt(0))),confidence:null});continue;}
   try{
    const r=await worker!.recognize("data:"+p.mime+";base64,"+p.base64);
    results.push({...p,text:r.data.text,confidence:r.data.confidence,error:r.data.text.trim()?undefined:"No text recognized. Enter text manually."});
   }catch{results.push({...p,text:"",confidence:null,error:"OCR failed. Enter text manually or retry OCR."});}
  }
  return results;
 }finally{if(worker)await worker.terminate();}
}
export function reviewedToText(page:ReviewedPage):PreparedPage{
 if(!page.text.trim())throw Error("Page "+page.number+" has no reviewed text.");
 return {number:page.number,mime:"text/plain",base64:encodeBytes(new TextEncoder().encode(page.text))};
}
