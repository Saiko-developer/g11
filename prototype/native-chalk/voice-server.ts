import { liveTutorNarration, type LiveAttempt } from "../../src/lib/tutor/live-narration.server";
import {withinDeadline} from "./generation";
import {estimateDuration} from "./timeline";
type VoiceAttempt={model:string;reason:string;ms:number};
export class NativeVoiceError extends Error {
 constructor(public readonly attempts:VoiceAttempt[]){super("No voice provider returned valid audio");this.name="NativeVoiceError"}
}
// Leave enough time for actual Burmese speech, not just the API round trip.
export const nativeLiveTurnBudget=(text:string)=>Math.max(24000,Math.min(60000,Math.ceil(estimateDuration(text)*1000)+12000));
export async function generateVoice(text:string) {
 const started=performance.now(), attempts:LiveAttempt[]=[];
 let audio:Awaited<ReturnType<typeof liveTutorNarration>>=null;
 const liveBudget=nativeLiveTurnBudget(text);
 try{audio=await withinDeadline(liveBudget+1000,signal=>liveTutorNarration(text,signal,attempts,["gemini-4-live"],liveBudget,true));}
 catch{attempts.push({model:"gemini-4-live",reason:"deadline_or_connection_failed",ms:Math.round(performance.now()-started)})}
 if(audio) {
   const wav=Buffer.alloc(44+audio.samples.length*2);
   wav.write("RIFF",0);wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);
   wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(audio.rate,24);wav.writeUInt32LE(audio.rate*2,28);
   wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(wav.length-44,40);
   audio.samples.forEach((s,i)=>wav.writeInt16LE(s,44+i*2));
   return {bytes:wav,mime:"audio/wav",model:audio.model,ms:Math.round(performance.now()-started),attempts,duration:audio.samples.length/audio.rate};
 }
 throw new NativeVoiceError(attempts);
}
