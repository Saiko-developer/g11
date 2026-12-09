import {describe,it,expect} from "vitest";
import {getAcademyTextbook,narrowEvidence} from "./knowledge.server";
describe("Companion Academy retrieval",()=>{
 it("retrieves actual Grade 12 Unit 1 paragraph one",async()=>{const r=await getAcademyTextbook({grade:12,unit:1,skill:"reading",scope:"paragraph",number:1});expect(r).toHaveProperty("evidence",expect.stringContaining("‘Manner’ refers to the way of doing something."));expect(JSON.stringify(r)).not.toContain("birthplace");});
 it("never substitutes another paragraph",async()=>{const r=await getAcademyTextbook({grade:12,unit:1,skill:"reading",scope:"paragraph",number:999});expect(r).toHaveProperty("error");});
 it("retrieves indexed exercise only",()=>{expect(narrowEvidence("A. Rewrite.\n\n[Exercise A · Question 1] First\n\n[Exercise A · Question 2] Second","exercise",2,"A")).toEqual({evidence:"A. Rewrite.\n\n[Exercise A · Question 2] Second"});});
});