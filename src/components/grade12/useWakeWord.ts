import {useEffect,useRef,useState} from "react";
type RecognitionResult={isFinal:boolean;0:{transcript:string}};
type Recognition={lang:string;continuous:boolean;interimResults:boolean;processLocally:boolean;onresult:((e:{resultIndex:number;results:ArrayLike<RecognitionResult>})=>void)|null;onerror:((e:{error:string})=>void)|null;onend:(()=>void)|null;onstart:(()=>void)|null;start:()=>void;abort:()=>void};
type Options={langs:string[];processLocally:true};
type Constructor={new():Recognition;available?:(o:Options)=>Promise<string>;install?:(o:Options)=>Promise<boolean>};
const api=()=>{const w=window as unknown as {SpeechRecognition?:Constructor;webkitSpeechRecognition?:Constructor};return w.SpeechRecognition??w.webkitSpeechRecognition;};
const options:Options={langs:["en-US"],processLocally:true};
export function matchesWakeWord(raw:string){return /^(?:(?:hey|hi|hello|okay|ok)\s+)?(?:jarvis|javis|saya owl|sayar owl|saya all|sayar all)[.!?, ]*$/i.test(raw.trim());}
export function useWakeWord(paused:boolean,onWake:()=>void){
 const [enabled,setEnabled]=useState(false),[status,setStatus]=useState("Off"),[error,setError]=useState("");
 const ref=useRef<Recognition|null>(null),generation=useRef(0),callback=useRef(onWake);callback.current=onWake;
 function disable(){generation.current++;setEnabled(false);ref.current?.abort();ref.current=null;setStatus("Off");}
 async function enable(){const id=++generation.current;setError("");setStatus("Preparing wake word");try{const C=api();if(!C?.available||!C.install||!("processLocally" in new C()))throw Error("On-device wake word is not supported in this browser. Use manual conversation.");const available=await C.available(options);if(id!==generation.current)return;if(available!=="available"){if(!["downloadable","downloading"].includes(available)||!await C.install(options))throw Error("Local English speech pack unavailable.");}if(id!==generation.current)return;setEnabled(true);setStatus("Standby");}catch(e){if(id===generation.current){setEnabled(false);setStatus("Off");setError(e instanceof Error?e.message:"Wake word unavailable");}}}
 useEffect(()=>{if(!enabled||paused){setStatus(enabled?"Paused":"Off");return;}let cancelled=false,triggered=false,failed=false,retry:ReturnType<typeof setTimeout>|undefined;const C=api();if(!C)return;const r=new C();r.lang="en-US";r.processLocally=true;r.continuous=true;r.interimResults=false;ref.current=r;
 const begin=()=>{if(cancelled||triggered||failed||document.hidden)return;try{r.start();}catch{failed=true;setError("Could not start local microphone. Enable wake word again.");setEnabled(false);}};
 r.onstart=()=>{if(!cancelled)setStatus("Listening for name");};
 r.onresult=e=>{if(cancelled||triggered||document.hidden)return;for(let i=e.resultIndex;i<e.results.length;i++){const row=e.results[i];if(row.isFinal&&matchesWakeWord(row[0].transcript)){triggered=true;setStatus("Waking");r.abort();callback.current();break;}}};
 r.onerror=e=>{if(cancelled||triggered||e.error==="aborted"||e.error==="no-speech")return;failed=true;setError("Local wake word: "+e.error);setEnabled(false);};
 r.onend=()=>{if(!cancelled&&!triggered&&!failed&&!document.hidden)retry=setTimeout(begin,500);};
 const visibility=()=>{clearTimeout(retry);if(document.hidden){r.abort();setStatus("Paused");}else retry=setTimeout(begin,500);};document.addEventListener("visibilitychange",visibility);begin();
 return()=>{cancelled=true;clearTimeout(retry);document.removeEventListener("visibilitychange",visibility);r.onresult=null;r.onerror=null;r.onend=null;r.onstart=null;try{r.abort();}catch{}if(ref.current===r)ref.current=null;};
 },[enabled,paused]);
 useEffect(()=>()=>{generation.current++;try{ref.current?.abort();}catch{}},[]);
 return {enabled,status,error,enable,disable};
}
