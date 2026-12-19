import {fireEvent,render,screen,waitFor} from "@testing-library/react";
import {describe,it,expect,vi} from "vitest";
import {ClassroomPlayerFrame} from "./ClassroomPlayerFrame";
import type {useClassroom} from "./useClassroom";
const makeEngine=()=>({
 progress:{cursor:0},boardCursor:0,boardSeconds:8,mediaTime:{cursor:0,elapsed:8,duration:20,buffered:20},
 playing:false,loading:false,volume:1,playbackRate:1,manual:false,
 pause:vi.fn(),move:vi.fn(),seekAudio:vi.fn(),setVolume:vi.fn(),setPlaybackRate:vi.fn(),toggleManual:vi.fn(),
}) as unknown as ReturnType<typeof useClassroom>;
describe("Focused classroom",()=>{
 it("starts in viewport focus, exposes only one player, and restores navigation when leaving",async()=>{
  const engine=makeEngine(),onLeave=vi.fn();
  const {container}=render(<><aside data-testid="navigation"><button>Navigation</button></aside><ClassroomPlayerFrame title="Grammar" subtitle="Grade 10" transcript="First sentence. Second sentence." engine={engine} start={0} end={3} canPlay canNavigate canRepeat canAsk onPlay={vi.fn()} onRepeat={vi.fn()} onAsk={vi.fn()} onLeave={onLeave}><div>Drawing</div></ClassroomPlayerFrame></>);
  const player=container.querySelector("[data-classroom-focus]")!;
  expect(player).toHaveAttribute("data-classroom-focus","true");
  expect(screen.getByTestId("navigation")).toHaveProperty("inert",true);
  expect(screen.getByLabelText("Current narration subtitle")).toBeVisible();
  fireEvent.click(screen.getByRole("button",{name:"Back to lessons"}));
  await waitFor(()=>expect(onLeave).toHaveBeenCalled());
  expect(engine.pause).toHaveBeenCalled();
  expect(player).toHaveAttribute("data-classroom-focus","false");
  expect(screen.getByTestId("navigation")).toHaveProperty("inert",false);
 });
 it("keeps focused screen open for contextual AI voice and uses existing seek/play settings",async()=>{
  const engine=makeEngine(),onAsk=vi.fn(),onPlay=vi.fn();
  const {container}=render(<ClassroomPlayerFrame title="Grammar" subtitle="Grade 10" transcript="First phrase. Second phrase." engine={engine} start={0} end={4} canPlay canNavigate canRepeat canAsk onPlay={onPlay} onRepeat={vi.fn()} onAsk={onAsk}>{ask=><button onClick={()=>ask("Noun")}>Noun</button>}</ClassroomPlayerFrame>);
  fireEvent.click(screen.getByRole("button",{name:"Play"}));expect(onPlay).toHaveBeenCalled();
  fireEvent.change(screen.getByRole("slider",{name:"Audio seek"}),{target:{value:12}});expect(engine.seekAudio).toHaveBeenCalledWith(12);
  fireEvent.click(screen.getByRole("button",{name:"Playback settings"}));
  fireEvent.click(screen.getByRole("button",{name:"1.25x"}));expect(engine.setPlaybackRate).toHaveBeenCalledWith(1.25);
  fireEvent.click(screen.getByRole("button",{name:"Noun"}));
  await waitFor(()=>expect(onAsk).toHaveBeenCalledWith("Noun"));
  expect(container.querySelector("[data-classroom-focus]")).toHaveAttribute("data-classroom-focus","true");
 });
 it("reveals a required guided checkpoint instead of covering it",()=>{
  const engine=makeEngine(),props={title:"Reading",subtitle:"Grade 10",transcript:"Read this.",engine,start:0,end:3,canPlay:true,canNavigate:true,canRepeat:true,canAsk:true,onPlay:vi.fn(),onRepeat:vi.fn(),onAsk:vi.fn()};
  const {rerender,container}=render(<><ClassroomPlayerFrame {...props}><div>Drawing</div></ClassroomPlayerFrame><button>Knowledge check</button></>);
  rerender(<><ClassroomPlayerFrame {...props} suspendFocus><div>Drawing</div></ClassroomPlayerFrame><button>Knowledge check</button></>);
  expect(container.querySelector("[data-classroom-focus]")).toHaveAttribute("data-classroom-focus","false");
  expect(screen.getByRole("button",{name:"Knowledge check"})).toHaveProperty("inert",false);
 });
});

it("displays known approved MP3 duration before loading but disables seek until native metadata",()=>{
 const engine=makeEngine();
 engine.mediaTime={cursor:-1,elapsed:0,duration:0,buffered:0};
 engine.approvedDurationAt=(cursor)=>cursor===0?108:0;
 render(<ClassroomPlayerFrame title="Reading" subtitle="Grade 12" transcript="Listen." engine={engine} start={0} end={3} canPlay canNavigate canRepeat canAsk onPlay={vi.fn()} onRepeat={vi.fn()} onAsk={vi.fn()}><div>Drawing</div></ClassroomPlayerFrame>);
 expect(screen.getByText("0:00 / 1:48")).toBeVisible();
 expect(screen.getByRole("slider",{name:"Audio seek"})).toBeDisabled();
});
