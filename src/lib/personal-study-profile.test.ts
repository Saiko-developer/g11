import { describe, expect, it } from "vitest";
import { initialProfile, latestProfile, validProfile } from "./personal-study-profile";
const row=(id:string,savedAt:number,minutes:number)=>({id:"personal-study-profile:v2:"+id,data:{type:"personal-study-profile",version:2,savedAt,profile:{...initialProfile,minutes}}});
describe("account study profile",()=>{
  it("keeps a valid profile even when the student is unsure of their skills",()=>expect(validProfile(initialProfile)).toBe(true));
  it("restores the newest edit across grades and devices",()=>expect(latestProfile([row("a",100,15),row("b",200,60)])?.profile.minutes).toBe(60));
  it("ignores unrelated drafts and malformed profiles",()=>expect(latestProfile([{id:"exam-draft",data:row("a",100,15).data},row("b",200,99),row("c",90,30)])?.profile.minutes).toBe(30));
  it("uses a stable tie breaker for simultaneous edits",()=>expect(latestProfile([row("a",100,15),row("b",100,60)])?.profile.minutes).toBe(60));
  it("rejects unknown skill labels and invalid coverage",()=>{expect(validProfile({...initialProfile,weak:["unknown"]})).toBe(false);expect(validProfile({...initialProfile,coverage:"invalid"})).toBe(false);});
});
