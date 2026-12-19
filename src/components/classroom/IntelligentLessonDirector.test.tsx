import {fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {IntelligentLessonDirector} from "./IntelligentLessonDirector";
const clip={id:"approved-clip",order:1,text:"Thus, manners can be good or bad, polite or impolite. Translation.",narrationHash:"a".repeat(64),audioApproved:true};
const pages=[{title:"Reading",anchor:"",elements:[
  {id:"source",type:"text",cue:"",x:50,y:85,text:"Thus, manners can be good or bad, polite or impolite."},
  {id:"mark",type:"highlight",cue:"Translation",target:"source",style:"underline"}
]}];
afterEach(()=>vi.unstubAllGlobals());
it("requires a review after every drawing edit and approves only the selected exact recording",async()=>{
  const fetcher=vi.fn(async(_url:string,init:RequestInit)=>{
    const input=JSON.parse(String(init.body));
    return Response.json(input.action==="generate"?{draft:{narration:clip.text,pages},version:"version-1"}:input.action==="validate"?{valid:true}:{approved:true});
  });
  vi.stubGlobal("fetch",fetcher);
  render(<IntelligentLessonDirector skill="reading" clips={[clip,{...clip,id:"unapproved",audioApproved:false}]}/>);
  expect(screen.queryByRole("option",{name:/unapproved/})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Generate draft"}));
  await screen.findByText("Draft ready. Review, edit and validate before approval.");
  const narration=screen.getByRole("textbox",{name:"Narration"}) as HTMLTextAreaElement;
  expect(narration.readOnly).toBe(true);
  expect(narration.value).toBe(clip.text);
  expect(screen.getByRole("button",{name:"Approve visual revision"})).toBeDisabled();
  fireEvent.change(screen.getByRole("slider",{name:"Preview narration position"}),{target:{value:"1"}});
  fireEvent.click(screen.getByRole("button",{name:"Validate draft"}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Approve visual revision"})).toBeEnabled());
  fireEvent.change(screen.getByRole("textbox",{name:"Drawing actions JSON"}),{target:{value:JSON.stringify(pages)}});
  expect(screen.getByRole("button",{name:"Approve visual revision"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Validate draft"}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Approve visual revision"})).toBeEnabled());
  fireEvent.click(screen.getByRole("button",{name:"Approve visual revision"}));
  await screen.findByText(/Approved new visual revision/);
  expect(JSON.parse(String(fetcher.mock.calls.at(-1)?.[1].body))).toMatchObject({action:"approve",mode:"whiteboard",clip:clip.id,hash:clip.narrationHash,version:"version-1",draft:{narration:clip.text}});
});
