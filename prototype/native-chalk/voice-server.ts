import { liveTutorNarration, type LiveAttempt } from "../../src/lib/tutor/live-narration.server";
import { generateVoxCloudAudio } from "../../src/lib/permanent-audio/vox-cloud-api.server";
import { VOX_CLOUD_DEFAULTS } from "../../src/lib/permanent-audio/vox-cloud-settings";
export async function generateVoice(text:string) {
 const started=performance.now(), attempts:LiveAttempt[]=[];
 const audio=await liveTutorNarration(text,AbortSignal.timeout(12000),attempts,["gemini-4-live"]);
 if(audio) {
   const wav=Buffer.alloc(44+audio.samples.length*2);
   wav.write("RIFF",0);wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);
   wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(audio.rate,24);wav.writeUInt32LE(audio.rate*2,28);
   wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(wav.length-44,40);
   audio.samples.forEach((s,i)=>wav.writeInt16LE(s,44+i*2));
   return {bytes:wav,mime:"audio/wav",model:audio.model,ms:Math.round(performance.now()-started),attempts,duration:audio.samples.length/audio.rate};
 }
 if(process.env.NATIVE_CHALK_VOX_ENABLED!=="true") throw Error("Gemini Live unavailable; VoxCPM2 opt-in not configured: "+attempts.map(a=>a.reason).join(", "));
 const bytes=Buffer.from(await generateVoxCloudAudio(text,VOX_CLOUD_DEFAULTS.instruction,null,AbortSignal.timeout(90000)));
 const mime=bytes.subarray(0,4).toString()==="RIFF"?"audio/wav":bytes.subarray(0,3).toString()==="ID3" || (bytes[0]===255 && (bytes[1]&224)===224)?"audio/mpeg":null;
 if(!mime) throw Error("Invalid Vox audio format");
 return {bytes,mime,model:"VoxCPM2",ms:Math.round(performance.now()-started),attempts,duration:null};
}
