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
