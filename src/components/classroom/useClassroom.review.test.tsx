import {act,renderHook,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {useClassroom} from "./useClassroom";
import type {ReadingLesson} from "@/lib/classroom/types";

const {putLearning}=vi.hoisted(()=>({putLearning:vi.fn(async()=>{})}));
vi.mock("@/lib/offline-learning",()=>({getLearning:vi.fn(async()=>undefined),pendingClassroom:vi.fn(),putLearning,readLearning:vi.fn(),saveLearning:vi.fn()}));
vi.mock("@/lib/learning-sync",()=>({uploadClassroomProgress:vi.fn()}));
vi.mock("./board-audio-cache",()=>({readBoardAudio:vi.fn(async()=>new Blob(["approved mp3"],{type:"audio/mpeg"})),rememberBoardAudio:vi.fn()}));

class FakeAudio {
  static last:FakeAudio;
  currentTime=0;
  duration=20;
  ended=false;
  buffered={length:0};
  src="";
  onloadedmetadata:(()=>void)|null=null;
  onended:(()=>void)|null=null;
  ontimeupdate:(()=>void)|null=null;
  constructor(){FakeAudio.last=this;}
  async play(){this.ended=false;this.onloadedmetadata?.();}
  pause(){}
  finish(){this.currentTime=20;this.ended=true;this.ontimeupdate?.();this.onended?.();}
}
const lesson:ReadingLesson={id:"g12-u1-grammar-board",grade:12,unit:1,section:"grammar",version:"test",title:"Grammar",review:"draft",authoredNarration:["First point","Second point"],segments:[],questions:[]};
const initial={cursor:0,offset:4,completed:[],revision:1};
beforeEach(()=>{
  vi.clearAllMocks();
  vi.stubGlobal("Audio",FakeAudio);
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(JSON.stringify({admin:true,published:true,progress:initial,narration:lesson.authoredNarration}),{status:200})));
  vi.stubGlobal("URL",Object.assign(class extends URL {},{createObjectURL:()=> "blob:test",revokeObjectURL:()=>{}}));
});
afterEach(()=>vi.unstubAllGlobals());
describe("Admin recording preview",()=>{
  it("plays the cached recording, holds the drawing at the end and restores progress without completing a clip",async()=>{
    const {result}=renderHook(()=>useClassroom(lesson,"admin"));
    await waitFor(()=>expect(result.current.ready).toBe(true));
    act(()=>{expect(result.current.previewDrawing(0)).toBe(true);});
    await waitFor(()=>expect(result.current.playing).toBe(true));
    act(()=>FakeAudio.last.finish());
    expect(result.current.playing).toBe(false);
    expect(result.current.progress.cursor).toBe(0);
    expect(result.current.progress.completed).toEqual([]);
    expect(result.current.mediaTime.elapsed).toBe(20);
    expect(putLearning).not.toHaveBeenCalled();
    act(()=>result.current.endDrawingReview());
    expect(result.current.progress).toEqual(initial);
    expect(putLearning).not.toHaveBeenCalled();
  });
  it("retains normal clip completion outside of review",async()=>{
    const {result}=renderHook(()=>useClassroom(lesson,"student"));
    await waitFor(()=>expect(result.current.ready).toBe(true));
    act(()=>result.current.resume());
    await waitFor(()=>expect(result.current.playing).toBe(true));
    act(()=>FakeAudio.last.finish());
    await waitFor(()=>expect(result.current.progress.cursor).toBe(1));
    expect(result.current.progress.completed).toContain(0);
    expect(putLearning).toHaveBeenCalled();
  });
});
it("uses cached native metadata immediately and does not reset the playhead on later duration changes",async()=>{
 class CachedMetadataAudio extends FakeAudio{
   readyState=1;
   ondurationchange:(()=>void)|null=null;
   async play(){this.ended=false;}
 }
 vi.stubGlobal("Audio",CachedMetadataAudio);
 const publishedLesson={...lesson,approvedAudioDurations:{0:19}};
 const {result}=renderHook(()=>useClassroom(publishedLesson, "student"));
 await waitFor(()=>expect(result.current.ready).toBe(true));
 expect(result.current.approvedDurationAt(0)).toBe(19);
 act(()=>result.current.resume());
 await waitFor(()=>expect(result.current.playing).toBe(true));
 const a=FakeAudio.last as CachedMetadataAudio;
 expect(a.currentTime).toBe(4);
 expect(result.current.mediaTime.duration).toBe(20);
 act(()=>{a.currentTime=7;a.ondurationchange?.();});
 expect(a.currentTime).toBe(7);
 expect(result.current.mediaTime.elapsed).toBe(7);
 expect(result.current.progress.completed).toEqual([]);
});
