import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useState } from "react";
import { ChalkDrawingBoard } from "./ChalkDrawingBoard";
import { buildGrade12BoardLesson } from "@/lib/classroom/grade12-board-lesson";
import archive from "@/data/classroom/grade12-unit1-reading-split-scripts.json";

const auth=vi.hoisted(()=>({admin:true}));
vi.mock("@/components/AuthGate",()=>({useAuth:()=>({access:{is_admin:auth.admin,status:"active"}})}));
const narration=archive[2].text;
const support={title:"Good manners",notes:["Reviewed"],focus:[],formulas:[]};
const lesson=buildGrade12BoardLesson(1,"reading","Lesson","unchanged",[{id:"clip",text:narration,support}]);
const pause=vi.fn();
function Fixture({elapsed=0,playing=false}:{elapsed?:number;playing?:boolean}){
  const [enabled,setEnabled]=useState(false);
  return <ChalkDrawingBoard lesson={lesson} cursor={0} narration={narration} elapsed={elapsed} duration={30} boardSupport={support} labEnabled={enabled} onLabToggle={()=>setEnabled(x=>!x)} playing={playing} onPause={pause}/>;
}
it("preserves the old board by default and enables admin preview without saving",()=>{
  auth.admin=true;
  const {container,rerender}=render(<Fixture/>);
  const summary=()=>container.querySelector("[data-board-summary]")?.getAttribute("data-board-summary");
  expect(screen.getByRole("button",{name:"Try Teaching Lab pilot"})).toBeEnabled();
  fireEvent.click(screen.getByRole("button",{name:"Try Teaching Lab pilot"}));
  expect(screen.getByRole("status")).toHaveTextContent("estimated intra-clip cues");
  const initial=summary();
  rerender(<Fixture elapsed={29} playing/>);
  expect(summary()).not.toEqual(initial);
  rerender(<Fixture elapsed={0} playing={false}/>);
  expect(summary()).toEqual(initial);
  fireEvent.click(screen.getByRole("button",{name:"Paragraph reference"}));
  expect(screen.getByRole("button",{name:"Paragraph reference"})).toHaveAttribute("aria-pressed","true");
  rerender(<Fixture elapsed={0} playing/>);
  expect(screen.getByRole("button",{name:"Paragraph reference"})).toHaveAttribute("aria-pressed","false");
  expect(lesson.version).toBe("unchanged");
  expect(lesson.existingAudio?.[0].text).toBe(narration);
});
it("does not expose the pilot to normal students",()=>{
  auth.admin=false;
  render(<Fixture/>);
  expect(screen.queryByRole("button",{name:"Try Teaching Lab pilot"})).toBeNull();
  auth.admin=true;
});

import reviewed from "@/data/classroom/grade12-unit1-reading-split-board-drafts.json";
import {waitFor} from "@testing-library/react";
it("opens the real clip 22 local comprehension plan without an AI request and retains it after a provider failure",async()=>{
  const script=archive[21].text;
  const support=reviewed["22"].support;
  const lesson=buildGrade12BoardLesson(1,"reading","Good Manners","same-audio-version",[{id:"clip-22",text:script,support}]);
  const fetchMock=vi.fn(async()=>new Response(JSON.stringify({error:"Providers unavailable",attempts:[{provider:"Gemini",model:"gemini",outcome:"failed",reason:"Provider overloaded",durationMs:5,statusCode:503}]}),{status:422}));
  vi.stubGlobal("fetch",fetchMock);
  try{
    render(<ChalkDrawingBoard lesson={lesson} cursor={0} narration={script} elapsed={0} duration={180} boardSupport={support} labEnabled onLabToggle={vi.fn()}/>);
    expect(screen.getByRole("status")).toHaveTextContent("Local teaching plan");
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Next drawing"}));
    expect(screen.getByRole("heading",{name:"Exercise A · Question 1"})).toBeVisible();
    expect(screen.getByText("good enough to be considered satisfactory")).toBeVisible();
    // The crypto digest is not available in every jsdom runtime. Stub only the digest.
    const digest=vi.spyOn(crypto,"subtle","get").mockReturnValue({digest:vi.fn(async()=>new Uint8Array(32).buffer)} as unknown as SubtleCrypto);
    try{
      fireEvent.click(screen.getByRole("button",{name:"Enhance with AI (optional)"}));
      await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("Local visual plan remains available"));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("button",{name:"Approve drawing"})).toBeNull();
      expect(screen.getByRole("status")).toHaveTextContent("Local teaching plan");
    }finally{digest.mockRestore();}
  }finally{vi.unstubAllGlobals();}
});
