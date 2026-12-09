import {describe,it,expect} from "vitest";
import {parseStudyCommand} from "./study-command";
describe("companion study commands",()=>{
 it("opens a specific lesson",()=>expect(parseStudyCommand("Open Unit 3 grammar")).toEqual({kind:"lesson",unit:3,skill:"grammar"}));
 it("starts mixed practice",()=>expect(parseStudyCommand("Practise 10 grammar questions")).toEqual({kind:"grammar",count:10,unit:undefined}));
 it("starts unit practice",()=>expect(parseStudyCommand("Open Unit 3 Grammar and give me 10 questions")).toEqual({kind:"grammar",unit:3,count:10}));
 it("creates a short plan",()=>expect(parseStudyCommand("I have only 15 minutes today")).toEqual({kind:"revision",minutes:15}));
 it("rejects negated and out of range commands",()=>{expect(parseStudyCommand("Don't open Unit 3 grammar")).toBeNull();expect(parseStudyCommand("Practise 100 grammar questions")).toBeNull();});
});