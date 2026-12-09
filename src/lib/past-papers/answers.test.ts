import {describe,it,expect} from "vitest";import {applySuggestion,parseAnswerSuggestions} from "./answers";
const q={number:"1",text:"Original",marks:1,topics:[],acceptedAnswers:[]};
const s={number:"1",status:"answered" as const,acceptedAnswers:["goes"],markingCriteria:"1 mark",explanation:"Example",topics:["Grammar"],reason:""};
describe("answer review",()=>{it("keeps original text and requires review",()=>expect(applySuggestion(q,s)).toMatchObject({text:"Original",aiAnswerPending:true}));it("does not replace unresolved question",()=>expect(applySuggestion(q,{...s,status:"needs_review"})).toBe(q));it("rejects unmatched identifiers",()=>expect(()=>parseAnswerSuggestions(JSON.stringify([s]),["2"])).toThrow());});
