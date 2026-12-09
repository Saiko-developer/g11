import {describe,it,expect} from "vitest";
import {checkFileSignature,normalizeExtraction} from "./extraction";
describe("past paper extraction",()=>{
 it("rejects disguised files",()=>expect(()=>checkFileSignature(new Uint8Array([1,2,3]),"application/pdf")).toThrow());
 it("accepts PDF signature",()=>expect(()=>checkFileSignature(new Uint8Array([37,80,68,70,45]),"application/pdf")).not.toThrow());
 it("does not invent answers",()=>{const r=normalizeExtraction({totalMarks:null,durationMinutes:null,warnings:["Missing answer key"],sections:[{key:"I",instructions:"Answer",marks:null,questions:[{number:"1",text:"Question",marks:null}]}]},{year:2025,region:"Example",paperCode:"A",sourceReference:"Example",paperType:"matriculation"});expect(r.paper.sections[0].questions[0].acceptedAnswers).toEqual([]);expect(r.warnings).toHaveLength(1);});
});
