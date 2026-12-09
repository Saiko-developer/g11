import {Buffer} from "node:buffer";
type Locale="my-MM"|"en-US";
function config(){const key=process.env.AZURE_SPEECH_KEY?.trim(),region=process.env.AZURE_SPEECH_REGION?.trim();if(!key||!region||! /^[a-z0-9]+$/.test(region))throw Error("Configure AZURE_SPEECH_KEY and AZURE_SPEECH_REGION.");return {key,region};}
const calls:number[]=[];
function limit(){const now=Date.now();while(calls.length&&calls[0]<now-60000)calls.shift();if(calls.length>=20)throw Error("Voice pilot busy.");calls.push(now);}
export async function transcribe(wav:string,locale:Locale){
 const {key,region}=config();const bytes=Buffer.from(wav,"base64");if(bytes.length<44||bytes.length>640044||bytes.toString("ascii",0,4)!=="RIFF"||bytes.toString("ascii",8,12)!=="WAVE"||bytes.readUInt16LE(20)!==1||bytes.readUInt16LE(22)!==1||bytes.readUInt32LE(24)!==16000||bytes.readUInt16LE(34)!==16)throw Error("Invalid recording.");
 limit();const r=await fetch("https://"+region+".stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language="+locale+"&format=simple",{method:"POST",headers:{"Ocp-Apim-Subscription-Key":key,"Content-Type":"audio/wav; codecs=audio/pcm; samplerate=16000","Accept":"application/json"},body:new Uint8Array(bytes),signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error("Azure recognition HTTP "+r.status);const result=await r.json();return {text:result.RecognitionStatus==="Success"&&typeof result.DisplayText==="string"?result.DisplayText.slice(0,1500):""};
}
const xml=(s:string)=>s.replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[ch]??ch));
export async function speak(text:string,locale:Locale){
 const {key,region}=config();limit();const voice=locale==="my-MM"?"my-MM-ThihaNeural":"en-US-GuyNeural";
 const ssml='<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="'+locale+'"><voice name="'+voice+'">'+xml(text)+'</voice></speak>';
 const r=await fetch("https://"+region+".tts.speech.microsoft.com/cognitiveservices/v1",{method:"POST",headers:{"Ocp-Apim-Subscription-Key":key,"Content-Type":"application/ssml+xml","X-Microsoft-OutputFormat":"audio-24khz-48kbitrate-mono-mp3"},body:ssml,signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error("Azure speech HTTP "+r.status);const audio=Buffer.from(await r.arrayBuffer());if(!audio.length||audio.length>2000000)throw Error("Invalid voice response");return {audio:audio.toString("base64"),voice};
}
