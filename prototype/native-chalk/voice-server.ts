import { liveTutorNarration, type LiveAttempt } from "../../src/lib/tutor/live-narration.server";
import { generateVoxCloudAudio, VoxCloudError, VoxCloudLengthError, type VoxCloudPhase } from "../../src/lib/permanent-audio/vox-cloud-api.server";
import { VOX_CLOUD_DEFAULTS } from "../../src/lib/permanent-audio/vox-cloud-settings";
import {withinDeadline} from "./generation";
import {estimateDuration} from "./timeline";
type VoiceAttempt={model:string;reason:string;ms:number};
export class NativeVoiceError extends Error {
 constructor(public readonly attempts:VoiceAttempt[]){super("No voice provider returned valid audio");this.name="NativeVoiceError"}
}
// Explicit pilot or global off switches still win. The user requested Vox as
// fallback; don't require a second opt-in just for this admin-only pilot.
export function pilotVoxEnabled(env:NodeJS.ProcessEnv=process.env){
 return env.NATIVE_CHALK_VOX_ENABLED?.trim()!=="false"&&env.AUDIO_VOXCPM2_CLOUD_ENABLED?.trim()!=="false";
}
// Leave enough time for actual Burmese speech, not just the API round trip.
export const nativeLiveTurnBudget=(text:string)=>Math.max(24000,Math.min(60000,Math.ceil(estimateDuration(text)*1000)+12000));
const VOX_BUDGET=110000; // Same per-submission limit as Audio Manager.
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
 const diagnostics:VoiceAttempt[]=[...attempts];
 if(!pilotVoxEnabled()){diagnostics.push({model:"VoxCPM2",reason:"disabled",ms:0});throw new NativeVoiceError(diagnostics)}
 const voxBegin=performance.now();
 let phase:VoxCloudPhase="submission";
 try{
  const bytes=Buffer.from(await withinDeadline(VOX_BUDGET,signal=>generateVoxCloudAudio(text,VOX_CLOUD_DEFAULTS.instruction,null,signal,p=>{phase=p})));
  const mime=bytes.subarray(0,4).toString()==="RIFF"&&bytes.subarray(8,12).toString()==="WAVE"?"audio/wav":bytes.subarray(0,3).toString()==="ID3"||(bytes[0]===255&&(bytes[1]&224)===224)?"audio/mpeg":null;
  if(!mime||bytes.length<44)throw Error("invalid_audio_format");
  diagnostics.push({model:"VoxCPM2",reason:"success",ms:Math.round(performance.now()-voxBegin)});
  return {bytes,mime,model:"VoxCPM2",ms:Math.round(performance.now()-started),attempts:diagnostics,duration:null};
 }catch(e){
  const message=e instanceof Error?e.message:"";
  const deadlineHit=performance.now()-voxBegin>=VOX_BUDGET-100||/timed out|TimeoutError/i.test(message);
  const status=/HTTP (\d{3})/.exec(message)?.[1];
  const reason=e instanceof VoxCloudLengthError?"input_too_long":e instanceof VoxCloudError&&e.retryable?"rate_limit_or_busy":deadlineHit?phase+"_timeout":status?"provider_http_"+status:message==="invalid_audio_format"?"invalid_audio_format":/connection failed|lost the queue response|interrupted/i.test(message)?phase+"_connection_failed":e instanceof VoxCloudError?phase+"_provider_unavailable":phase+"_failed";
  diagnostics.push({model:"VoxCPM2",reason,ms:Math.round(performance.now()-voxBegin)});
  throw new NativeVoiceError(diagnostics);
 }
}
