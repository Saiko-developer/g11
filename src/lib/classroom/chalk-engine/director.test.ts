import {describe,it,expect} from "vitest";
import {chalkDirectorPrompt,chalkQualityIssues} from "./director";
import {generatedPagesSchema} from "./validated";

const narration="Identify the noun. Explain its meaning. Now transform the sentence.";
const element=(id:string,cue:string,x=100,y=100)=>({type:"text",id,cue,x,y,text:id});
const pages=(value:unknown)=>generatedPagesSchema.parse(value);
describe("Context-aware Chalk director",()=>{
 it("selects real teaching methods for each curriculum section",()=>{
   expect(chalkDirectorPrompt("grammar")).toContain("grammatical roles");
   expect(chalkDirectorPrompt("writing")).toContain("do not produce a complete essay");
   expect(chalkDirectorPrompt("reading")).toContain("answer structure");
   expect(chalkDirectorPrompt("vocabulary")).toContain("collocation");
   expect(chalkDirectorPrompt("listening")).toContain("speaker relationships");
   expect(chalkDirectorPrompt("speaking")).toContain("turn order");
 });
 it("accepts a progression and rejects content that appears after its page has ended",()=>{
   const valid=[{title:"Identify",anchor:"",elements:[element("noun","Identify the noun"),element("meaning","Explain its meaning",100,240)]},{title:"Transform",anchor:"Now transform",elements:[element("transform","Now transform")]}];
   expect(chalkQualityIssues(pages(valid),narration)).toEqual([]);
   valid[0].elements[1].cue="Now transform";
   expect(chalkQualityIssues(pages(valid),narration)).toContain("Element cues must follow the active page in spoken order");
 });
 it("rejects clipped text and backwards reveals",()=>{
   const result=pages([{title:"Rule",anchor:"",elements:[element("meaning","Explain its meaning",100,0),element("noun","Identify the noun",100,200)]}]);
   expect(chalkQualityIssues(result,narration)).toEqual(expect.arrayContaining(["Drawing extends beyond the board","Element cues must follow the active page in spoken order"]));
 });
 it("rejects a static long transcript even if its empty cues are syntactically valid",()=>{
   expect(chalkQualityIssues(pages([{title:"Rule",anchor:"",elements:[element("noun","")]}]),narration.repeat(4))).toContain("Longer narration needs progressive visual cues");
 });
});
