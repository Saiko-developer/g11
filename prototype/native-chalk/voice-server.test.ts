import {beforeEach,expect,it,vi} from "vitest";
const {live}=vi.hoisted(()=>({live:vi.fn()}));
vi.mock("../../src/lib/tutor/live-narration.server",()=>({liveTutorNarration:live}));
import {generateVoice,NativeVoiceError,nativeLiveTurnBudget} from "./voice-server";
beforeEach(()=>{live.mockReset()});
it("uses verified Gemini PCM only and encodes a playable WAV",async()=>{
 live.mockResolvedValue({samples:new Int16Array(2400),rate:24000,model:"gemini-4-live"});
 const result=await generateVoice("Can");
 expect(result.mime).toBe("audio/wav");expect(result.duration).toBe(.1);
 expect(result.bytes.subarray(0,4).toString()).toBe("RIFF");
 expect(live.mock.calls[0][3]).toEqual(["gemini-4-live"]);
 expect(live.mock.calls[0][4]).toBe(24000);expect(live.mock.calls[0][5]).toBe(true);
});
it("reports Gemini failure without invoking another voice provider",async()=>{
 live.mockImplementation(async(_text,_signal,attempts)=>{attempts.push({model:"gemini-4-live",reason:"turn_completion_timeout",ms:10});return null});
 await expect(generateVoice("Can")).rejects.toMatchObject({attempts:[{model:"gemini-4-live",reason:"turn_completion_timeout"}]});
 expect(live).toHaveBeenCalledTimes(1);
});
it("allows longer Burmese speech and bounds the Gemini turn",()=>{
 const longer="ဒီနေ့ အင်္ဂလိပ်စာ လေ့လာကြမယ်။".repeat(17);
 expect(nativeLiveTurnBudget(longer)).toBeGreaterThan(24000);
 expect(nativeLiveTurnBudget(longer)).toBeLessThanOrEqual(60000);
});
