import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({user:vi.fn(),pilot:vi.fn()}));
vi.mock("@/lib/api-guard.server",()=>({requireUser:mocks.user}));
vi.mock("../../../prototype/native-chalk/server",()=>({pilotRequest:mocks.pilot}));
import {adminPilot} from "./native-chalk";
const request=()=>new Request("https://academy.example/api/native-chalk?action=lesson",{method:"POST",headers:{authorization:"Bearer test"},body:"{}"});
describe("Native Chalk hosted admin pilot",()=>{
 beforeEach(()=>{vi.resetAllMocks();mocks.user.mockResolvedValue({userId:"admin-123"});mocks.pilot.mockResolvedValue(Response.json({ok:true}));});
 afterEach(()=>vi.unstubAllGlobals());
 it("blocks missing user credentials before touching providers",async()=>{
  mocks.user.mockResolvedValue(Response.json({error:"Unauthorized"},{status:401}));
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  expect((await adminPilot(request())).status).toBe(401);expect(fetcher).not.toHaveBeenCalled();expect(mocks.pilot).not.toHaveBeenCalled();
 });
 it("blocks non-admin and failed role checks",async()=>{
  const fetcher=vi.fn().mockResolvedValue(Response.json(false));vi.stubGlobal("fetch",fetcher);
  expect((await adminPilot(request())).status).toBe(403);expect(mocks.pilot).not.toHaveBeenCalled();
 });
 it("passes verified user identity and action to isolated handler",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json(true)));
  const req=request();expect((await adminPilot(req)).status).toBe(200);
  expect(mocks.pilot).toHaveBeenCalledWith(req,"admin-123","lesson");
 });
});
it("allows only authenticated read-only published requests to bypass the admin role gate",async()=>{
 mocks.user.mockResolvedValue({userId:"student-123"});mocks.pilot.mockResolvedValue(Response.json({ok:true}));
 const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
 const req=new Request("https://academy.example/api/native-chalk?action=published-voice",{method:"POST",body:"{}"});
 expect((await adminPilot(req)).status).toBe(200);
 expect(mocks.pilot).toHaveBeenCalledWith(req,"student-123","published-voice",false,false);
 expect(fetcher).not.toHaveBeenCalled();
});
