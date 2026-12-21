import { describe, expect, it, vi } from "vitest";
import { matchingNarration, pcmSamples } from "./live-narration.server";
describe("Tutor Live narration validation", () => {
  it("accepts punctuation and whitespace differences", () => {
    expect(matchingNarration("Present Perfect. သင်ကြမယ်။", "present perfect သင်ကြမယ်")).toBe(true);
  });
  it("rejects omitted or added teaching content", () => {
    expect(matchingNarration("She has not gone.", "She has gone.")).toBe(false);
    expect(matchingNarration("Hello.", "Hello everyone.")).toBe(false);
    expect(matchingNarration("", "")).toBe(false);
  });
  it("decodes little-endian signed PCM and rejects partial samples", () => {
    expect([...pcmSamples(new Uint8Array([0, 128, 255, 127, 1, 0]))]).toEqual([-32768, 32767, 1]);
    expect(() => pcmSamples(new Uint8Array([0]))).toThrow();
  });
});

describe("Native Chalk buffered voice completion", () => {
  // Only the isolated Chalk caller opts in, and the same exact transcript
  // validation applies whether or not the server sends turnComplete.
  async function simulate(contents: Record<string, unknown>[], completeAtGeneration = true) {
    vi.resetModules();
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubEnv("TUTOR_LIVE_NARRATION", "true");
    const {liveTutorNarration}=await import("./live-narration.server");
    const closed=vi.fn();
    const controller=new AbortController();
    class FakeSocket extends EventTarget {
      binaryType="";
      constructor(_url:string){super();queueMicrotask(()=>this.dispatchEvent(new Event("open")))}
      send(message:string){
        const emit=(data:unknown)=>this.dispatchEvent(new MessageEvent("message",{data:JSON.stringify(data)}));
        if(JSON.parse(message).setup)queueMicrotask(()=>emit({setupComplete:{}}));
        else queueMicrotask(()=>{
          for(const serverContent of contents)emit({serverContent});
          // Force deadline if the adapter is still waiting for turnComplete.
          controller.abort();
        });
      }
      close(){closed()}
    }
    vi.stubGlobal("WebSocket",FakeSocket);
    const attempts: import("./live-narration.server").LiveAttempt[]=[];
    try{
      const result=await liveTutorNarration("Can ကို သင်ပါမယ်။",controller.signal,attempts,["gemini-4-live"],24000,completeAtGeneration);
      return {result,attempts,closed};
    }finally{vi.unstubAllGlobals();vi.unstubAllEnvs()}
  }
  const audio={modelTurn:{parts:[{inlineData:{mimeType:"audio/pcm;rate=24000",data:Buffer.alloc(4800,1).toString("base64")}}]}};
  const exact={outputTranscription:{text:"Can ကို သင်ပါမယ်။"}};
  it("returns the complete verified audio on generationComplete without waiting for playback turnComplete",async()=>{
    const {result,attempts,closed}=await simulate([audio,exact,{generationComplete:true}]);
    expect(result?.samples.length).toBe(2400);
    expect(attempts[0].reason).toBe("success");
    expect(closed).toHaveBeenCalledTimes(1);
  });
  it("rejects mismatched and missing narration and interrupted turns",async()=>{
    expect((await simulate([audio,{outputTranscription:{text:"different"}},{generationComplete:true}])).attempts[0].reason).toBe("transcription_mismatch");
    expect((await simulate([audio,{generationComplete:true}])).attempts[0].reason).toBe("missing_transcription");
    expect((await simulate([audio,exact,{interrupted:true,generationComplete:true}])).attempts[0].reason).toBe("interrupted");
    expect((await simulate([exact,{generationComplete:true}])).attempts[0].reason).toBe("empty_audio");
  });
  it("does not accept audio and matching transcript without a completion signal",async()=>{
    const {result,attempts}=await simulate([audio,exact]);
    expect(result).toBeNull();expect(attempts[0].reason).toBe("turn_completion_timeout");
  });
  it("preserves existing Tutor completion behavior unless explicitly enabled",async()=>{
    const delayed=await simulate([audio,exact,{generationComplete:true}],false);
    expect(delayed.result).toBeNull();
    expect((await simulate([audio,exact,{turnComplete:true}],false)).result).not.toBeNull();
  });
});
