import {expect,it} from "vitest";
import {lessons} from "./catalog";
import {fixture} from "./fixture";
import {reviewTeaching,teachingDepth} from "./pedagogy";
import {validate} from "./contract";
import type {Clip} from "./schema";

const can=lessons[0];
it("rejects the old abbreviated single-example lesson and requests all textbook uses",()=>{
 expect(()=>reviewTeaching(can,fixture(can))).toThrow("IncompleteTeaching");
 expect(teachingDepth(can,false)).toContain("EVERY use and example");
 expect(teachingDepth(can,false)).toContain("WHY");
});
it("requires the source examples even when the narration is long enough",()=>{
 const clip=fixture(can);
 clip.segments.push({newBoard:false,narration:"ဒီအကြောင်းကို ရှင်းပြပါတယ်။".repeat(10),elements:[]});
 clip.segments[1].narration+=" မြန်မာလို ရှင်းပြတာပါ။".repeat(8);
 clip.segments[2].narration+=" မြန်မာလို ရှင်းပြတာပါ။".repeat(8);
 expect(()=>reviewTeaching(can,clip)).toThrow("IncompleteTeaching");
});
it("accepts source coverage across multiple substantive segments without requiring filler drawings",()=>{
 const examples=JSON.parse(can.source).examples as {en:string}[];
 const clip:Clip={title:"Can",reply:"Ready",segments:examples.map(({en},i)=>({
  newBoard:i===0,...(i===0?{boardTitle:"Can",boardPlan:"Heading at top"}:{}),
  narration:en+" မြန်မာလို အဓိပ္ပာယ်နဲ့ သုံးစွဲပုံကို ရှင်းပြပါတယ်။".repeat(5),
  elements:i===0?[{type:"text",id:"a",cue:en,x:70,y:100,text:en}]:[]
 }))};
 expect(()=>validate(clip)).not.toThrow();
 expect(()=>reviewTeaching(can,clip)).not.toThrow();
});
it("keeps Writing task answers private and allows concise contextual follow-ups",()=>{
 const writing=lessons.find(l=>l.id==="writing-b")!;
 expect(teachingDepth(writing,false)).toContain("Never fill the assigned table");
 expect(teachingDepth(writing,true)).toContain("actual question");
 expect(()=>reviewTeaching(writing,fixture(writing),true)).not.toThrow();
});
