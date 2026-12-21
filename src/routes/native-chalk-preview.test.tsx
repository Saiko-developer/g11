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
