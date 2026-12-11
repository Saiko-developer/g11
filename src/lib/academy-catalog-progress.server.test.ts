import { expect, it, vi } from "vitest";
import { academyCatalogProgress } from "./academy-catalog-progress.server";

const query = vi.hoisted(() => ({from:vi.fn(), pages:new Map<string,unknown[][]>()}));
vi.mock("./permanent-audio/catalog.server",()=>({
  audioCatalog:async()=>Array.from({length:501},(_,i)=>({id:String(i).padStart(4,"0")})),
  supplementalClip:()=>[],
}));
vi.mock("./permanent-audio/store.server",()=>({audioDb:()=>({from:query.from})}));

it("paginates catalog and version metadata, counts each active clip once and ignores stale versions",async()=>{
  const rows=Array.from({length:501},(_,i)=>({
    id:String(i).padStart(4,"0"),grade:11,unit:1,section:"reading",script_hash:"current",
    approved_version:i===0?"approved":null,
  }));
  query.pages.set("lesson_mp3_catalog",[rows.slice(0,500),[...rows.slice(500),{...rows[0],id:"orphan"}]]);
  query.pages.set("lesson_mp3_versions",[[
    {id:"approved",clip_id:"0000",script_hash:"current",status:"approved"},
    {id:"pending",clip_id:"0000",script_hash:"current",status:"pending"},
    {id:"stale",clip_id:"0001",script_hash:"previous",status:"pending"},
    {id:"other",clip_id:"elsewhere",script_hash:"current",status:"approved"},
  ]]);
  const filters:unknown[][]=[];
  query.from.mockImplementation((table:string)=>{
    const builder={
      select:()=>builder,not:()=>builder,order:()=>builder,limit:()=>builder,is:()=>builder,in:()=>builder,
      eq:(...args:unknown[])=>{filters.push([table,...args]);return builder;},
      gt:(...args:unknown[])=>{filters.push([table,...args]);return builder;},
      abortSignal:async()=>({data:query.pages.get(table)?.shift(),error:null}),
    };
    return builder;
  });
  const result=await academyCatalogProgress({version:2,grade:11,unit:1,section:"reading"},new AbortController().signal);
  const totals={registered:501,generated:1,approved:1,missing:500,pending:1};
  expect(result).toEqual({totals,groups:[{grade:11,unit:1,section:"reading",...totals}]});
  expect(filters).toContainEqual(["lesson_mp3_catalog","id","0499"]);
  expect(filters).toContainEqual(["lesson_mp3_versions","clip.grade",11]);
  expect(query.from.mock.calls.flat()).toEqual(["lesson_mp3_catalog","lesson_mp3_versions","lesson_mp3_catalog"]);
});
