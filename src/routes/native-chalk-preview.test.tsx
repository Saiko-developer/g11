import { render,fireEvent,screen,cleanup,waitFor } from "@testing-library/react";
import { afterEach,expect,it,vi } from "vitest";
import { NativeChalkLab } from "../../prototype/native-chalk/app";
import { fixture } from "../../prototype/native-chalk/fixture";
import { lessons } from "../../prototype/native-chalk/catalog";
afterEach(()=>{cleanup();vi.unstubAllGlobals()});
it("opens the admin lab, loads a Grammar fixture and switches to a Writing lesson",async()=>{
 const fetcher=vi.fn(async(input:string,init?:RequestInit)=>{
  if(input.includes("action=status"))return Response.json({providers:[],geminiVoice:false,voxEnabled:false});
  const {id}=JSON.parse(String(init?.body));const lesson=lessons.find(l=>l.id===id)!;
  return Response.json({clip:fixture(lesson),metrics:{provider:"offline fixture"},cache:"not applicable"});
 });
 vi.stubGlobal("fetch",fetcher);
 const {container}=render(<NativeChalkLab/>);
 fireEvent.click(screen.getByRole("button",{name:"Start lesson"}));
 await waitFor(()=>expect(container.querySelector("svg[data-board-summary]")).toBeTruthy());
 fireEvent.click(screen.getByRole("button",{name:"Writing"}));
 fireEvent.change(screen.getByLabelText("Lesson"),{target:{value:"writing-b"}});
 fireEvent.click(screen.getByRole("button",{name:"Start lesson"}));
 await waitFor(()=>expect(container.querySelector("svg[data-board-summary]")).toBeTruthy());
 expect(JSON.parse(fetcher.mock.calls.at(-1)?.[1]?.body as string)).toEqual({id:"writing-b",mode:"fixture"});
});
it("keeps the generated lesson usable when voice fails and retries without regenerating",async()=>{
 const fetcher=vi.fn(async(input:string,init?:RequestInit)=>{
  if(input.includes("action=status"))return Response.json({providers:["mock"],geminiVoice:true,voxEnabled:true});
  if(input.includes("action=voice"))return Response.json({error:"No voice",attempts:[{model:"gemini-4-live",reason:"transcription_mismatch",ms:1}]},{status:424});
  return Response.json({clip:fixture(lessons[0]),clipId:"generated-test",voiceTicket:"test-ticket",metrics:{provider:"mock generated"},cache:"hit"});
 });
 vi.stubGlobal("fetch",fetcher);
 const {container}=render(<NativeChalkLab/>);
 fireEvent.change(screen.getByLabelText("Generation mode"),{target:{value:"live"}});
 fireEvent.click(screen.getByRole("button",{name:"Start lesson"}));
 await waitFor(()=>expect(container.querySelector("svg[data-board-summary]")).toBeTruthy());
 fireEvent.click(screen.getByRole("button",{name:"Play",exact:true}));
 await screen.findByText("gemini-4-live: transcription_mismatch");
 fireEvent.click(screen.getByRole("button",{name:"Play without sound"}));
 expect(screen.getByText(/Generated lesson · silent playback/)).toBeTruthy();
 fireEvent.change(screen.getByLabelText("Timeline"),{target:{value:"5"}});
 expect(Number((screen.getByLabelText("Timeline") as HTMLInputElement).value)).toBe(5);
 expect(container.querySelector("svg[data-board-summary]")?.getAttribute("data-board-summary")).toContain("Modal auxiliary");
 fireEvent.click(screen.getByRole("button",{name:"Retry voice"}));
 await screen.findByText("gemini-4-live: transcription_mismatch");
 const calls=fetcher.mock.calls.filter(([u])=>u.includes("action=voice"));
 expect(calls.length).toBeGreaterThanOrEqual(2);
 expect(JSON.parse(String(calls[0][1]?.body)).voiceTicket).toBe("test-ticket");
 expect(fetcher.mock.calls.filter(([u])=>u.includes("action=lesson"))).toHaveLength(1);
});
it("reviews and approves a draft, then opens the published read-only playback",async()=>{
 const fetcher=vi.fn(async(input:string,init?:RequestInit)=>{
  if(input.includes("action=status"))return Response.json({providers:["mock"],geminiVoice:true,durableCache:true});
  if(input.includes("action=approve"))return Response.json({approved:true});
  if(input.includes("action=published"))return Response.json({clip:fixture(lessons[0]),clipId:"draft",approved:true,metrics:{provider:"mock"},cache:"published"});
  return Response.json({clip:fixture(lessons[0]),clipId:"draft",canApprove:true,approved:false,metrics:{provider:"mock"},cache:"hit"});
 });
 vi.stubGlobal("fetch",fetcher);
 render(<NativeChalkLab/>);
 fireEvent.change(screen.getByLabelText("Generation mode"),{target:{value:"live"}});
 fireEvent.click(screen.getByRole("button",{name:"Start lesson"}));
 fireEvent.click(await screen.findByRole("button",{name:"Approve lesson"}));
 await screen.findByText("Approved for shared playback");
 fireEvent.change(screen.getByLabelText("Generation mode"),{target:{value:"published"}});
 fireEvent.click(screen.getByRole("button",{name:"Start lesson"}));
 await waitFor(()=>expect(fetcher.mock.calls.some(([url])=>url.includes("action=published"))).toBe(true));
 expect(screen.queryByRole("button",{name:"Approve lesson"})).toBeNull();
});
it("buffers the next approved audio segment and uses measured audio durations for playback",async()=>{
 const {Player}=await import("../../prototype/native-chalk/player");
 const {visibleAt}=await import("../../prototype/native-chalk/timeline");
 const calls:string[]=[];
 const audioElements:FakeAudio[]=[];
 class FakeAudio extends EventTarget {
  duration=8;currentTime=0;playbackRate=1;preload="";
  constructor(){super();audioElements.push(this)}
  set src(_s:string){queueMicrotask(()=>this.dispatchEvent(new Event("loadedmetadata")))}
  removeAttribute(){}
  play(){return Promise.resolve()}
  pause(){}
 }
 vi.stubGlobal("Audio",FakeAudio);
 vi.stubGlobal("fetch",vi.fn(async(url:string,init:RequestInit)=>{calls.push(url+":"+JSON.parse(String(init.body)).segment);return new Response(new Uint8Array(10),{headers:{"content-type":"audio/wav"}})}));
 const originalURL=URL;
 vi.stubGlobal("URL",class extends originalURL{static createObjectURL(){return "blob:fake"}static revokeObjectURL(){}});
 const player=new Player();
 const c=fixture(lessons[0]);
 try{
  player.load("published-test",c.segments,true,{publishedLesson:lessons[0].id});
  player.play();
  await waitFor(()=>expect(player.getSnapshot().status).toBe("playing"));
  await waitFor(()=>expect(calls).toHaveLength(3));
  expect(calls.every(s=>s.includes("published-voice"))).toBe(true);
  await waitFor(()=>expect(player.getSnapshot().timeline.segDurs).toEqual([8,8,8]));
  const playing=audioElements[1]; // first metadata probe, then persistent player
  playing.currentTime=4;
  await waitFor(()=>expect(player.getSnapshot().time).toBe(4));
  expect(visibleAt(player.getSnapshot().timeline,4).items.length).toBeGreaterThan(0);
  player.pause();expect(player.getSnapshot().status).toBe("paused");
 }finally{player.destroy()}
});
it("warms exactly the first verified voice on lesson load and reuses it when Play is pressed",async()=>{
 const {Player}=await import("../../prototype/native-chalk/player");
 let release!:()=>void;const pending=new Promise<void>(r=>release=r);
 const calls:string[]=[];
 class FakeAudio extends EventTarget {
  duration=8;currentTime=0;playbackRate=1;preload="";
  set src(_s:string){queueMicrotask(()=>this.dispatchEvent(new Event("loadedmetadata")))}
  removeAttribute(){} play(){return Promise.resolve()} pause(){}
 }
 vi.stubGlobal("Audio",FakeAudio);
 vi.stubGlobal("fetch",vi.fn(async(_url:string,init:RequestInit)=>{
  calls.push(JSON.parse(String(init.body)).text);await pending;
  return new Response(new Uint8Array(10),{headers:{"content-type":"audio/wav"}});
 }));
 const originalURL=URL;
 vi.stubGlobal("URL",class extends originalURL{static createObjectURL(){return "blob:fake"}static revokeObjectURL(){}});
 const player=new Player();const clip=fixture(lessons[0]);
 try{
  player.load("warm",clip.segments,true,{voiceTicket:"ticket",warmup:true});
  await waitFor(()=>expect(calls).toEqual([clip.segments[0].narration]));
  expect(player.getSnapshot().status).toBe("idle");
  player.play();release();
  await waitFor(()=>expect(player.getSnapshot().status).toBe("playing"));
  await waitFor(()=>expect(calls).toHaveLength(3));
  expect(calls.filter(t=>t===clip.segments[0].narration)).toHaveLength(1);
 }finally{player.destroy()}
});
