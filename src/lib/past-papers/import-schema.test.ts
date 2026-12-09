import { describe, expect, it } from "vitest";
import { parsePastPaperImport } from "./import-schema";
const sample = () => ({schemaVersion:1,grade:12,subject:"English",year:2025,region:"Test",paperCode:"fixture",sourceReference:"Synthetic test fixture",paperType:"school_mock",totalMarks:1,durationMinutes:1,sections:[{key:"I",instructions:"Answer",marks:1,questions:[{number:"1",text:"Test question",marks:1}]}]});
describe("past paper draft import",()=>{
 it("accepts a valid draft",()=>expect(parsePastPaperImport(JSON.stringify(sample())).grade).toBe(12));
 it("rejects another grade",()=>expect(()=>parsePastPaperImport(JSON.stringify({...sample(),grade:11}))).toThrow());
 it("rejects injected publication status",()=>expect(()=>parsePastPaperImport(JSON.stringify({...sample(),published:true}))).toThrow());
 it("rejects unknown passages",()=>{const s=sample();Object.assign(s.sections[0].questions[0],{passageKey:"missing"});expect(()=>parsePastPaperImport(JSON.stringify(s))).toThrow();});
 it("rejects duplicate question numbers",()=>{const s=sample();s.sections[0].questions.push({...s.sections[0].questions[0]});expect(()=>parsePastPaperImport(JSON.stringify(s))).toThrow();});
});
