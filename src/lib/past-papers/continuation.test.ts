import {describe,it,expect} from "vitest";
import {normalizeExtraction,MISSING_SECTION_INSTRUCTIONS} from "./extraction";
import {mergePagePapers} from "./merge-pages";
import {assertPublishable} from "./publication";
const metadata={year:2025,region:"Example",paperCode:"EXAMPLE",sourceReference:"Example source",paperType:"matriculation" as const};
const page=(instructions:unknown,number:string)=>normalizeExtraction({totalMarks:null,durationMinutes:null,warnings:[],sections:[{key:"I",instructions,marks:null,questions:[{number,text:"Original question "+number,marks:1,acceptedAnswers:["Example answer"]}]}]},metadata);
describe("page continuation instructions",()=>{
 it("marks absent instructions without inventing source text",()=>{const r=page(null,"2");expect(r.paper.sections[0].instructions).toBe(MISSING_SECTION_INSTRUCTIONS);expect(r.warnings).toHaveLength(1);});
 it("merges a continuation with matching section identifier",()=>{const r=mergePagePapers([page("Answer these questions.","1").paper,page(undefined,"2").paper]);expect(r.paper.sections).toHaveLength(1);expect(r.paper.sections[0].instructions).toBe("Answer these questions.");expect(r.paper.sections[0].questions.map(q=>q.number)).toEqual(["1","2"]);});
 it("retains conflicting instructions instead of silently merging",()=>{const r=mergePagePapers([page("Answer.","1").paper,page("Complete.","2").paper]);expect(r.paper.sections).toHaveLength(2);});
 it("blocks publication with unresolved instructions",()=>expect(()=>assertPublishable(page(null,"2").paper)).toThrow("Missing original section instructions"));
 it("preserves instruction lines supplied as an array",()=>expect(page(["Answer.","Use English."],"1").paper.sections[0].instructions).toBe("Answer.\nUse English."));
});
