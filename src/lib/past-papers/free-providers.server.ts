type Part={type:"text";text:string}|{type:"image_url";image_url:{url:string}}|{type:"file";file:{filename:string;file_data:string}};
export const freeProviders=[
 {name:"OpenRouter",model:"openrouter/free",url:"https://openrouter.ai/api/v1/chat/completions",secret:"OPENROUTER_API_KEY"},
 {name:"Kilo",model:"kilo-auto/free",url:"https://ai-gateway.kilo.ai/api/v1/chat/completions",secret:"KILO_API_KEY"}
] as const;
export type FreeProvider=typeof freeProviders[number];
export async function freeCompletion(provider:FreeProvider,system:string,content:string|Part[],pdf=false,test=false,fetcher:typeof fetch=fetch){
 const key=process.env[provider.secret]?.trim();
 if(!key)throw new Error("Missing "+provider.secret);
 if(pdf&&provider.name!=="OpenRouter")throw new Error("PDF support not verified");
 const body={model:provider.model,messages:[{role:"system",content:system},{role:"user",content}],max_tokens:test?128:16000,stream:false,...(provider.name==="OpenRouter"?{provider:{max_price:{prompt:0,completion:0}},...(pdf?{plugins:[{id:"file-parser",pdf:{engine:"pdf-text"}}]}:{})}:{})};
 const res=await fetcher(provider.url,{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(test?20000:60000)});
 if(!res.ok)throw new Error("HTTP "+res.status);
 const r=await res.json();
 const choice=r.choices?.[0];
 if(choice?.finish_reason!=="stop"||typeof choice.message?.content!=="string"||!choice.message.content.trim())throw new Error("Incomplete response");
 return {text:choice.message.content,model:typeof r.model==="string"?r.model.slice(0,150):provider.model};
}
export function freeDocument(mime:string,base64:string,text?:string):string|Part[]{
 if(text!==undefined)return text;
 const url="data:"+mime+";base64,"+base64;
 return [{type:"text",text:"Transcribe this document."},mime==="application/pdf"?{type:"file",file:{filename:"paper.pdf",file_data:url}}:{type:"image_url",image_url:{url}}];
}
export function safeProviderError(e:unknown){
 const s=e instanceof Error?e.message:"";
 if(/^HTTP \d{3}$/.test(s)||/^Missing [A-Z_]+$/.test(s)||s==="Incomplete response"||s==="PDF support not verified")return s;
 if(s==="Invalid JSON response"||/^Schema validation failed(?:: [\w. ();-]+)?$/.test(s))return s.slice(0,250);
 if(e instanceof Error && (e.name==="TimeoutError"||e.name==="AbortError"))return "Request timed out";
 const status=(e as {statusCode?:number})?.statusCode;
 return typeof status==="number"?"HTTP "+status:"Request or validation failed";
}
