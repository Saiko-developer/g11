// Loaded only in the admin browser, never in SSR. Pinned version and matching worker.
 // CDN loading avoids changing the existing frozen Bun lockfile.
 type PdfPage={getTextContent():Promise<{items:unknown[]}>;getViewport(o:{scale:number}):{width:number;height:number};render(o:{canvasContext:CanvasRenderingContext2D;viewport:unknown}):{promise:Promise<void>};cleanup():void};
 type PdfDocument={numPages:number;getPage(n:number):Promise<PdfPage>;destroy():Promise<void>};
 type PdfModule={GlobalWorkerOptions:{workerSrc:string};getDocument(o:{data:Uint8Array;isEvalSupported:boolean;useSystemFonts:boolean}):{promise:Promise<PdfDocument>}};
 const version="4.10.38";
 export type PreparedPage={number:number;mime:"text/plain"|"image/jpeg";base64:string};
 export function encodeBytes(bytes:Uint8Array){let binary="";for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(binary);}
 export async function preparePdf(file:File,onProgress:(message:string)=>void):Promise<PreparedPage[]>{
  const base="https://cdn.jsdelivr.net/npm/pdfjs-dist@"+version+"/build/";
  let pdf:PdfModule;
  try{pdf=await import(/* @vite-ignore */ (base+"pdf.mjs")) as PdfModule;}catch{throw Error("PDF reader could not load. Check network access or upload individual page images.");}
  pdf.GlobalWorkerOptions.workerSrc=base+"pdf.worker.mjs";
  const doc=await pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:true}).promise;
  try{
   if(doc.numPages>20)throw Error("Maximum 20 pages per PDF. Split the document first.");
   const pages:PreparedPage[]=[];
   for(let n=1;n<=doc.numPages;n++){
    onProgress("Preparing page "+n+" of "+doc.numPages);
    const p=await doc.getPage(n);
    try{
     const content=await p.getTextContent();
     const text=content.items.map(item=>{const x=item as {str?:string;hasEOL?:boolean};return typeof x.str==="string"?x.str+(x.hasEOL?"\n":" "):"";}).join("").trim();
     if(text.replace(/\s/g,"").length>=100){pages.push({number:n,mime:"text/plain",base64:encodeBytes(new TextEncoder().encode(text))});continue;}
     const v=p.getViewport({scale:1});const viewport=p.getViewport({scale:Math.min(2.5,1800/Math.max(v.width,v.height))});
     const canvas=document.createElement("canvas");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
     const ctx=canvas.getContext("2d");if(!ctx)throw Error("Canvas unavailable.");
     await p.render({canvasContext:ctx,viewport}).promise;
     pages.push({number:n,mime:"image/jpeg",base64:canvas.toDataURL("image/jpeg",0.88).split(",")[1]});canvas.width=0;canvas.height=0;
    }finally{p.cleanup();}
   }
   return pages;
  }finally{await doc.destroy();}
 }
