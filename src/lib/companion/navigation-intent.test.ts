import {describe,it,expect} from "vitest";
import {navigationIntent} from "./companion";
describe("explicit navigation intent",()=>{
 it("routes mixed-language old questions to old",()=>{expect(navigationIntent("old question page ကို ဖွင့်ပေးပါ။")).toBe("old");});
 it("routes past papers",()=>{expect(navigationIntent("Open past papers")).toBe("old");});
 it("does not confuse revision with past papers",()=>{expect(navigationIntent("Open today's revision")).toBe("revision");});
 it("does not act on ordinary discussion or negation",()=>{expect(navigationIntent("What are old questions?")).toBeNull();expect(navigationIntent("Don't open old questions")).toBeNull();});
 it("does not choose between conflicting destinations",()=>{expect(navigationIntent("Open old questions and revision plan")).toBeNull();});
});
