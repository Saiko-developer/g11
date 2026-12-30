import {afterEach,expect,it,vi} from "vitest";
import {pilotFetch} from "./request";
afterEach(()=>vi.unstubAllGlobals());
it("advances only durable explicit progress and stops on successful final response",async()=>{
 const f=vi.fn().mockResolvedValueOnce(Response.json({code:"generation_progress",completed:1,total:3},{status:202})).mockResolvedValueOnce(Response.json({code:"generation_progress",completed:2,total:3},{status:202})).mockResolvedValueOnce(Response.json({clip:{title:"complete"}}));
 vi.stubGlobal("fetch",f);const progress=vi.fn();
 const result=await pilotFetch("lesson",{id:"one",mode:"live"},()=>true,undefined,progress);
 expect(result.status).toBe(200);expect(f).toHaveBeenCalledTimes(3);expect(progress.mock.calls.map(c=>c[0].completed)).toEqual([1,2]);
});
it("does not retry provider failures, ambiguous network failures or unchanged progress",async()=>{
 const f=vi.fn().mockResolvedValueOnce(Response.json({error:"provider failure"},{status:424})).mockRejectedValueOnce(Error("network")).mockImplementation(()=>Promise.resolve(Response.json({code:"generation_progress",completed:1,total:3},{status:202})));
 vi.stubGlobal("fetch",f);
 expect((await pilotFetch("lesson",{})).status).toBe(424);expect(f).toHaveBeenCalledTimes(1);
 await expect(pilotFetch("lesson",{})).rejects.toThrow("network");expect(f).toHaveBeenCalledTimes(2);
 await expect(pilotFetch("lesson",{})).rejects.toThrow("Invalid generation progress");expect(f).toHaveBeenCalledTimes(4);
});
