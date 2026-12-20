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
