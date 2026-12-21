import { describe,it,expect } from "vitest";
import { lessons } from "./catalog";
import { fixture } from "./fixture";
import { validate } from "./contract";
import { buildTimeline,cueFraction,visibleAt } from "./timeline";
describe("Native Chalk selected textbook pilot",()=>{
 it("covers the three modals, ten blanks, grammar B and two writing tasks",()=>{
  expect(lessons).toHaveLength(16);
  for(const l of lessons)expect(validate(fixture(l)).segments).toHaveLength(3);
 });
 it("matches Burmese cues exactly",()=>{
  expect(cueFraction("ကောင်းသော စကားလုံး can","စကားလုံး")).toBeGreaterThan(0);
  expect(cueFraction("ကောင်းသော စကားလုံး can","မရှိသော")).toBeNull();
 });
 it("keeps cues relative to measured audio durations and resets on seek",()=>{
  const c=validate(fixture(lessons[0])),t=buildTimeline(c.segments,[8,10,12]);
  expect(t.segStarts).toEqual([0,8,18]);expect(t.total).toBe(30);
  expect(visibleAt(t,29).items.length).toBeGreaterThan(visibleAt(t,1).items.length);
  expect(visibleAt(t,1).items.some(x=>x.el.id==="v")).toBe(false);
  expect(t.elements.every(e=>e.start>=t.segStarts[e.seg]&&e.start<t.segStarts[e.seg]+t.segDurs[e.seg])).toBe(true);
 });
 it("rejects missing cues and invalid highlight references",()=>{
  const c=fixture(lessons[0]);c.segments[0].elements[0].cue="not spoken";expect(()=>validate(c)).toThrow();
  const d=fixture(lessons[0]);const h=d.segments[1].elements.find(e=>e.type==="highlight");if(h?.type==="highlight")h.target="missing";expect(()=>validate(d)).toThrow();
 });
});
import { cached } from "./cache";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
it("coalesces identical concurrent jobs and persists validated content for replay",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"chalk-cache-test-"));
 try{
  let calls=0;const make=async()=>{calls++;await new Promise(r=>setTimeout(r,20));return fixture(lessons[0])};
  const results=await Promise.all([cached(dir,"same",make,validate),cached(dir,"same",make,validate),cached(dir,"same",make,validate)]);
  expect(calls).toBe(1);expect(results.map(v=>v.cache).sort()).toEqual(["miss","shared","shared"]);
  expect((await cached(dir,"same",make,validate)).cache).toBe("hit");expect(calls).toBe(1);
  await expect(cached(dir,"bad",async()=>{throw Error("provider unavailable")})).rejects.toThrow();
  expect((await cached(dir,"bad",make,validate)).cache).toBe("miss");
 }finally{await rm(dir,{recursive:true,force:true})}
});
it("reuses prior provider-keyed validated cache without requesting a model",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"chalk-cache-compat-"));
 try{
  const clip=fixture(lessons[0]);
  await cached(dir,"old-roster",async()=>clip,validate);
  const existing=await cached(dir,"stable-source",async()=>{throw Error("should not generate")},validate,["old-roster"]);
  expect(existing.cache).toBe("hit");expect(existing.value).toEqual(clip);
 }finally{await rm(dir,{recursive:true,force:true})}
});
