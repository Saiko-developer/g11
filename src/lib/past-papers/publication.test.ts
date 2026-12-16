import {describe,it,expect} from "vitest";
import {parsePastPaperImport} from "./import-schema";
import {assertPublishable,studentPaper,publicationIssues} from "./publication";
const fixture=()=>parsePastPaperImport(JSON.stringify({schemaVersion:1,grade:12,subject:"English",year:2025,region:"Example",paperCode:"A",sourceReference:"Example official source",paperType:"matriculation",totalMarks:1,durationMinutes:5,sections:[{key:"I",instructions:"Answer",marks:1,questions:[{number:"1",text:"Question",marks:1,acceptedAnswers:["Private answer"],markingCriteria:"Private rubric"}]}]}));
describe("publication",()=>{it("strips answer and rubric",()=>{const s=JSON.stringify(studentPaper(fixture()));expect(s).not.toContain("Private answer");expect(s).not.toContain("Private rubric");});it("rejects test paper",()=>expect(()=>assertPublishable({...fixture(),paperCode:"TEST-001"})).toThrow());it("rejects mock",()=>expect(()=>assertPublishable({...fixture(),paperType:"school_mock"})).toThrow());it("accepts reviewed official structure",()=>expect(()=>assertPublishable(fixture())).not.toThrow());});

it("reports precise source and answer blockers without changing draft",()=>{const p=fixture();p.sections[0].instructions="[ADMIN REVIEW: SECTION INSTRUCTIONS NOT PRESENT ON THIS PAGE]";p.sections[0].questions[0].text="[UNREADABLE]";p.sections[0].questions[0].aiAnswerPending=true;p.sections[0].passages=[{key:"box",text:"[UNREADABLE]"}];const issues=publicationIssues(p);expect(issues).toHaveLength(4);expect(issues).toContainEqual(expect.objectContaining({sectionIndex:0,questionIndex:0,field:"text"}));expect(issues).toContainEqual(expect.objectContaining({sectionIndex:0,passageIndex:0,field:"passage"}));expect(()=>assertPublishable(p)).toThrow("Section I");});

it("blocks inconsistent totals and publication of unresolved scanned identifiers", () => {
  const paper = fixture();
  paper.totalMarks = 25;
  paper.sections[0].marks = 85;
  paper.sections[0].key = "VIEL.";
  const issues = publicationIssues(paper);
  expect(issues.map(issue => issue.message)).toEqual(expect.arrayContaining([
    expect.stringContaining("Section marks conflict"),
    expect.stringContaining("Question marks conflict"),
    expect.stringContaining("Section identifier requires verification"),
  ]));
});
