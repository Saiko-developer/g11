import {describe,it,expect} from "vitest";
import {normalizeProviderShape} from "./extraction";
describe("provider shape normalization",()=>{
 it("normalizes identifiers and nullable marks without changing text",()=>{
 const v=normalizeProviderShape({sections:[{key:1,marks:"10",questions:[{number:2,text:"She _____",marks:"",passageKey:null}]}]}) as {sections:{key:string;marks:number;questions:Record<string,unknown>[]}[]};
 expect(v.sections[0].key).toBe("1");expect(v.sections[0].marks).toBe(10);expect(v.sections[0].questions[0]).toEqual({number:"2",text:"She _____",marks:null});
 });
 it("does not invent invalid marks",()=>{expect(normalizeProviderShape({totalMarks:"unknown"})).toMatchObject({totalMarks:"unknown"});});
});
