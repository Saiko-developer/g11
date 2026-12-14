import { expect,it } from "vitest";
import { assessmentPool,buildStudyPlan,studyDay,studyBank,objectiveStatus } from "./personal-learning-engine";
import { initialProfile } from "./personal-study-profile";
it("uses Myanmar calendar dates",()=>expect(studyDay(new Date("2026-12-13T18:00:00Z"))).toBe("2026-12-14"));
it("uses real curriculum questions and keeps the plan within the time budget",()=>{
 const bank=studyBank();const plan=buildStudyPlan({...initialProfile,minutes:60},bank,[],"2026-12-14");
 expect(plan.length).toBeGreaterThan(0);expect(plan.reduce((sum,t)=>sum+t.minutes,0)).toBeLessThanOrEqual(60);
 expect(plan.every(t=>t.questions.length>=4&&t.questions.every(q=>bank.some(b=>b.id===q.id)))).toBe(true);
});
it("does not assess unseen topics without prior evidence",()=>expect(assessmentPool(studyBank(),[],"2026-12-01","2026-12-07")).toEqual([]));

it("does not limit curriculum objectives by daily minutes",()=>{const bank=studyBank();expect(buildStudyPlan({...initialProfile,minutes:15},bank,[],"2026-12-14")).toEqual(buildStudyPlan({...initialProfile,minutes:120},bank,[],"2026-12-14"));});
it("does not treat unassessed content as proficient",()=>{expect(objectiveStatus(studyBank().slice(0,8),[],"2026-12-14").proficient).toBe(false);});
