import {afterEach,beforeEach,expect,it,vi} from "vitest";
const {live,vox}=vi.hoisted(()=>({live:vi.fn(),vox:vi.fn()}));
vi.mock("../../src/lib/tutor/live-narration.server",()=>({liveTutorNarration:live}));
vi.mock("../../src/lib/permanent-audio/vox-cloud-api.server",()=>({
 generateVoxCloudAudio:vox,VoxCloudError:class extends Error{},VoxCloudLengthError:class extends Error{}
}));
import {generateVoice,pilotVoxEnabled,NativeVoiceError,nativeLiveTurnBudget} from "./voice-server";
beforeEach(()=>{live.mockReset();vox.mockReset();vi.stubEnv("NATIVE_CHALK_VOX_ENABLED","");vi.stubEnv("AUDIO_VOXCPM2_CLOUD_ENABLED","")});
afterEach(()=>vi.unstubAllEnvs());
it("uses verified Gemini PCM first and encodes a playable WAV",async()=>{
 live.mockResolvedValue({samples:new Int16Array(2400),rate:24000,model:"gemini-4-live"});
 const result=await generateVoice("Can");
 expect(result.mime).toBe("audio/wav");expect(result.duration).toBe(.1);
 expect(result.bytes.subarray(0,4).toString()).toBe("RIFF");expect(vox).not.toHaveBeenCalled();
 expect(live.mock.calls[0][4]).toBe(24000);
 expect(live.mock.calls[0][5]).toBe(true);
});
it("falls back by default and keeps provider diagnostics",async()=>{
 live.mockImplementation(async(_text,_signal,attempts)=>{attempts.push({model:"gemini-4-live",reason:"transcription_mismatch",ms:10});return null});
 const wav=Buffer.alloc(48);wav.write("RIFF",0);wav.write("WAVE",8);vox.mockResolvedValue(wav);
 const result=await generateVoice("Can");
 expect(result.model).toBe("VoxCPM2");expect(result.attempts.map(a=>a.reason)).toEqual(["transcription_mismatch","success"]);
 expect(vox).toHaveBeenCalledTimes(1);
});
it("honors the global off switch and returns a structured error",async()=>{
 live.mockResolvedValue(null);vi.stubEnv("AUDIO_VOXCPM2_CLOUD_ENABLED","false");
 expect(pilotVoxEnabled()).toBe(false);
 await expect(generateVoice("Can")).rejects.toMatchObject({attempts:[{model:"VoxCPM2",reason:"disabled",ms:0}]});
 expect(vox).not.toHaveBeenCalled();
});
it("rejects invalid audio from fallback instead of caching it",async()=>{
 live.mockResolvedValue(null);vox.mockResolvedValue(Buffer.from("not an audio file"));
 await expect(generateVoice("Can")).rejects.toBeInstanceOf(NativeVoiceError);
 await expect(generateVoice("Can")).rejects.toMatchObject({attempts:[{model:"VoxCPM2",reason:"invalid_audio_format"}]});
});

it("allows longer Burmese speech and bounds the Gemini turn",()=>{
 const longer="ဒီနေ့ အင်္ဂလိပ်စာ လေ့လာကြမယ်။".repeat(17);
 expect(nativeLiveTurnBudget(longer)).toBeGreaterThan(24000);
 expect(nativeLiveTurnBudget(longer)).toBeLessThanOrEqual(60000);
});
it("reports the exact Vox queue timeout stage after Gemini fails",async()=>{
 live.mockResolvedValue(null);
 vox.mockImplementation(async(_text,_instruction,_reference,_signal,onPhase)=>{
  onPhase("queue");throw new Error("VoxCPM2 timed out during queue lookup.");
 });
 await expect(generateVoice("Can")).rejects.toMatchObject({attempts:[{model:"VoxCPM2",reason:"queue_timeout"}]});
 expect(vox).toHaveBeenCalledTimes(1);
});
