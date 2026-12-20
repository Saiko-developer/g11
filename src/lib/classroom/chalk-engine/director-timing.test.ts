import {expect,it} from "vitest";
import {directorCues,directorReviews,timingIssues,timingRows} from "./director-timing";
import {visualTimeline,visibleAt} from "../chalk-timeline";
import {localDirectorDraft} from "./lesson-director";
import archive from "@/data/classroom/grade12-unit1-reading-split-scripts.json";
it("uses reviewed cue seconds for both preview and classroom and rejects mismatched audio",()=>{
  const draft=localDirectorDraft("reading","clip",archive[3].text,{title:"Good Manners",notes:[],focus:[],formulas:[]})!;
  const cue=directorCues(draft.pages,draft.narration).find(c=>c.fraction>0)!;
  const timing={duration:100,marks:[{anchor:cue.anchor,startSeconds:28.5}]};
  expect(timingIssues(timing,draft.pages,draft.narration,100)).toEqual([]);
  expect(timingIssues(timing,draft.pages,draft.narration,101)).not.toEqual([]);
  expect(timingIssues({...timing,marks:[{anchor:"invented",startSeconds:20}]},draft.pages,draft.narration,100)).not.toEqual([]);
  expect(timingRows(draft.pages,draft.narration,100,timing).find(c=>c.anchor===cue.anchor)?.seconds).toBeCloseTo(28.5);
  const reviews=directorReviews(timing,100);
  const timeline=visualTimeline([{anchors:[cue.anchor]}],draft.narration,100,reviews,true);
  expect(visibleAt(timeline,28.49)[0].visible).toBe(false);
  expect(visibleAt(timeline,28.51)[0].visible).toBe(true);
  expect(directorReviews(timing,110)).toEqual([]);
});
