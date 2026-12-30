import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NativeChalkClassroom, nativeClassroomContext, supportsNativeChalk } from "./NativeChalkClassroom";
import { lessons } from "../../../prototype/native-chalk/catalog";
import { fixture } from "../../../prototype/native-chalk/fixture";
import { Player } from "../../../prototype/native-chalk/player";
import type { PopupCloudContext } from "@/lib/popup-cloud-transport";
import type { FollowupBoard } from "@/lib/classroom/chalk-engine/lesson";

const popup=vi.hoisted(()=>vi.fn());
vi.mock("@/components/SayaOwlHome",()=>({
  ClassroomSayaOwl: ({request,onClose,onDrawing}:{request:PopupCloudContext;onClose:()=>void;onDrawing:(b:FollowupBoard)=>void})=>{
    popup(request);
    return <><button onClick={()=>onDrawing({title:"Follow-up",steps:["Explain the word"]})}>Draw example</button><button onClick={onClose}>End conversation</button></>;
  },
}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.clearAllMocks()});

const lesson=lessons[0], clip=fixture(lesson);
function mockAudio(){
  const playing:FakeAudio[]=[];
  class FakeAudio extends EventTarget {
    duration=8; currentTime=0; playbackRate=1; preload="";
    set src(_url:string){queueMicrotask(()=>this.dispatchEvent(new Event("loadedmetadata")))}
    removeAttribute(){}
    play=vi.fn(async()=>{playing.push(this)});
    pause=vi.fn();
  }
  vi.stubGlobal("Audio",FakeAudio);
  const baseURL=URL;
  vi.stubGlobal("URL",class extends baseURL{static createObjectURL(){return "blob:voice"}static revokeObjectURL(){}});
  return playing;
}
it("limits interactive rollout to Grade 12 Unit 1 grammar/writing and grounds exercise guidance",()=>{
  expect(supportsNativeChalk(1,"grammar")).toBe(true);
  expect(supportsNativeChalk(1,"writing")).toBe(true);
  expect(supportsNativeChalk(1,"reading")).toBe(false);
  expect(supportsNativeChalk(2,"grammar")).toBe(false);
  const writing=lessons.find(l=>l.id==="writing-b")!;
  const context=nativeClassroomContext(writing,fixture(writing),1,4,"Current diagram","Letter format");
  expect(context.lesson).toContain(writing.source);
  expect(context.section).toContain("Current diagram");
  expect(context.section).toContain("paused at 4 seconds");
  expect(context.section).toContain("Do not complete the assigned exercise");
  expect(context.section).toContain("Letter format");
});
it("opens approved content, reads only published audio, shows voice drawings and resumes the lesson",async()=>{
  const audio=mockAudio();
  const fetcher=vi.fn(async(url:string,init:RequestInit)=>{
    const data=JSON.parse(String(init.body));
    if(url.includes("action=published-voice")){
      expect(data.clipId).toBe("approved-revision");expect(data.id).toBe(lesson.id);
      return new Response(new Uint8Array(10),{headers:{"content-type":"audio/wav"}});
    }
    expect(url).toContain("action=published");
    return Response.json({approved:true,clipId:"approved-revision",clip});
  });
  vi.stubGlobal("fetch",fetcher);
  render(<NativeChalkClassroom section="grammar" onExit={()=>{}}/>);
  const play=await screen.findByRole("button",{name:"Play"});
  await waitFor(()=>expect(play).toBeEnabled());
  fireEvent.click(play);
  await waitFor(()=>expect(audio.length).toBe(1));
  act(()=>{audio[0].currentTime=4});
  await waitFor(()=>expect(screen.getByLabelText("Interactive classroom whiteboard")).toHaveTextContent("Can"));
  fireEvent.click(screen.getByRole("button",{name:"Ask Saya Owl"}));
  expect(audio[0].pause).toHaveBeenCalled();
  expect(popup).toHaveBeenCalledWith(expect.objectContaining({grade:12,classroom:true,lesson:expect.stringContaining(lesson.source),section:expect.stringContaining("Modal auxiliary")}));
  fireEvent.click(screen.getByRole("button",{name:"Draw example"}));
  expect(screen.getByLabelText("Interactive classroom whiteboard")).toHaveTextContent("Explain the word");
  fireEvent.click(screen.getByRole("button",{name:"End conversation"}));
  await waitFor(()=>expect(audio.length).toBe(2));
  expect(screen.queryByText("Follow-up")).toBeNull();
  expect(fetcher.mock.calls.every(([url])=>url.includes("action=published"))).toBe(true);
});
it("does not generate on unapproved content and leaves the regular lesson accessible",async()=>{
  const fetcher=vi.fn(async()=>Response.json({error:"Not approved"},{status:404}));vi.stubGlobal("fetch",fetcher);
  const exit=vi.fn();
  render(<NativeChalkClassroom section="writing" onExit={exit}/>);
  await screen.findByText(/waiting for teacher approval/);
  expect(screen.queryByRole("button",{name:"Play"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Study regular lesson"}));
  expect(exit).toHaveBeenCalledTimes(1);expect(fetcher).toHaveBeenCalledTimes(1);
});
it("holds the current board until the next recording really starts",async()=>{
  const audio=mockAudio();
  let release!:()=>void;const pending=new Promise<void>(r=>release=r);
  const segments=structuredClone(clip.segments);
  segments[1].newBoard=true;
  vi.stubGlobal("fetch",vi.fn(async(_url:string,init:RequestInit)=>{
    if(JSON.parse(String(init.body)).segment===1) await pending;
    return new Response(new Uint8Array(10),{headers:{"content-type":"audio/wav"}});
  }));
  const player=new Player();
  try {
    player.load("revision",segments,true,{publishedLesson:lesson.id});
    player.play();await waitFor(()=>expect(player.getSnapshot().status).toBe("playing"));
    act(()=>{audio[0].dispatchEvent(new Event("ended"))});
    expect(player.getSnapshot().status).toBe("buffering");
    expect(player.getSnapshot().boardTime).toBeLessThan(player.getSnapshot().timeline.segStarts[1]);
    release();await waitFor(()=>expect(player.getSnapshot().status).toBe("playing"));
    expect(player.getSnapshot().boardTime).toBeGreaterThanOrEqual(player.getSnapshot().timeline.segStarts[1]);
  }finally{release();player.destroy()}
});
it("prepares verified audio once per segment without playing, and reuses it on Play",async()=>{
  const playing=mockAudio(), calls:string[]=[];
  vi.stubGlobal("fetch",vi.fn(async(_url:string,init:RequestInit)=>{
    calls.push(JSON.parse(String(init.body)).text);
    return new Response(new Uint8Array(10),{headers:{"content-type":"audio/wav"}});
  }));
  const player=new Player(), update=vi.fn();
  try{
    player.load("draft",clip.segments,true,{voiceTicket:"ticket",warmup:true});
    await player.prepareAll(update);
    expect(calls).toEqual(clip.segments.map(s=>s.narration));
    expect(update).toHaveBeenLastCalledWith(3,3);
    expect(playing).toHaveLength(0);
    player.play();await waitFor(()=>expect(player.getSnapshot().status).toBe("playing"));
    expect(calls).toHaveLength(3);
  }finally{player.destroy()}
});
