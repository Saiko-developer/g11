import { createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { academyProgress } from "./academy-progress.server";

const section = vi.hoisted(() => vi.fn());
const versions = vi.hoisted(() => vi.fn());
const catalog = vi.hoisted(() => vi.fn(async()=>({totals:{},groups:[]})));
vi.mock("./academy-catalog-progress.server", async importOriginal=>({
  ...await importOriginal<typeof import("./academy-catalog-progress.server")>(),
  academyCatalogProgress:catalog,
}));
vi.mock("./permanent-audio/store.server",()=>({audioDb:()=>({from:()=>{
  const query={select:()=>query,in:()=>query,order:()=>query,limit:()=>query,abortSignal:versions};
  return query;
}})}));
vi.mock("./classroom/grade12-board.server", () => ({ grade12BoardSection: section }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  section.mockReset();
  catalog.mockClear();
});

it("diagnoses runtime authentication failure without exposing either token", async () => {
  const token = "a".repeat(48);
  const mismatch = "b".repeat(48);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const send = (bearer: string) =>
    academyProgress(
      new Request("https://academy.example/api/academy-bridge/progress", {
        method: "POST",
        headers: { Authorization: "Bearer " + bearer },
        body: JSON.stringify({ grade: 12, unit: 2, section: "grammar" }),
      }),
    );
  vi.stubEnv("OWL_ACADEMY_BRIDGE", "false");
  expect((await send(token)).status).toBe(401);
  vi.stubEnv("OWL_ACADEMY_BRIDGE", "true");
  vi.stubEnv("OWL_WHITEBOARD_PILOT_SOURCE_TOKEN", undefined);
  expect((await send(token)).status).toBe(401);
  vi.stubEnv("OWL_WHITEBOARD_PILOT_SOURCE_TOKEN", token);
  expect((await send(mismatch)).status).toBe(401);
  expect(section).not.toHaveBeenCalled();
  expect(warn.mock.calls.map((call) => call[1])).toEqual([
    "bridge disabled",
    "source token missing or malformed",
    "source token mismatch",
  ]);
  section.mockResolvedValue([]);
  const response = await send(token);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    grade: 12,
    unit: 2,
    section: "grammar",
    registered: 0,
  });
});

it("separates pending review, existing jobs, and genuine missing narration for Unit 10 Reading",async()=>{
  const token="a".repeat(48);
  vi.stubEnv("OWL_ACADEMY_BRIDGE","true");
  vi.stubEnv("OWL_WHITEBOARD_PILOT_SOURCE_TOKEN",token);
  const narration="Exact Academy narration";
  const hash=createHash("sha256").update(narration).digest("hex");
  section.mockResolvedValue(["review","missing","job","approved"].map(id=>({
    id,registered:true,text:narration,narrationHash:hash,audioApproved:id==="approved",
  })));
  versions.mockResolvedValue({error:null,data:[
    {id:"saved",clip_id:"review",status:"pending",script_text:narration,script_hash:hash,storage_path:"private",bytes:50},
    {id:"queued",clip_id:"job",status:"queued",script_hash:hash},
  ]});
  const send=(auth:string)=>academyProgress(new Request("https://academy.example/api/academy-bridge/progress",{
    method:"POST",headers:{Authorization:"Bearer "+auth},
    body:JSON.stringify({version:2,grade:12,unit:10,section:"reading",audioDetails:true}),
  }));
  expect((await send("invalid")).status).toBe(401);
  expect(versions).not.toHaveBeenCalled();
  const response=await send(token);
  expect(response.status).toBe(200);
  expect(catalog).not.toHaveBeenCalled();
  const payload = await response.json();
  expect(payload.catalog).toBeNull();
  expect(payload.audioDetails).toMatchObject({total:3,clips:[
    {clip:"review",narration,narrationHash:hash,status:"review",version:{id:"saved",status:"pending"}},
    {clip:"missing",narration,narrationHash:hash,status:"generate",version:null},
    {clip:"job",narration,narrationHash:hash,status:"in-progress",version:{id:"queued",status:"queued"}},
  ]});
});
