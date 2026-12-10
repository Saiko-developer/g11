import {describe,it,expect} from "vitest";
import {telegramIntent} from "./telegram-intent";
import {contextFor,rememberTurn,followupCommand,clearContext} from "./telegram-context";
describe("Telegram conversation routing",()=>{
 for(const s of ["what should I do today?","study plan","give me a plan","What should I study today?"])it(s,()=>expect(telegramIntent(s)?.command).toBe("/today"));
 it("safe followup",()=>{expect(followupCommand("ok give me","/today")).toBe("/today");expect(followupCommand("ok give me","/remind_on")).toBeNull();});
 it("temporary isolated context",()=>{rememberTurn("a","study plan","plan","/today",null,1000);expect(contextFor("a",2000)?.command).toBe("/today");expect(contextFor("b",2000)).toBeUndefined();expect(contextFor("a",1801001)).toBeUndefined();clearContext("a");});
 it("no hypothetical plan",()=>expect(telegramIntent("What is a study plan?")).toBeNull());
});
