import {describe,it,expect,vi} from "vitest";
import {freeProviders,freeCompletion,freeDocument} from "./free-providers.server";
describe("free extraction routing",()=>{
 it("uses free router and free PDF engine",async()=>{vi.stubEnv("OPENROUTER_API_KEY","test");try{const f=vi.fn(async(_url:unknown,init:RequestInit)=>{const b=JSON.parse(String(init.body));expect(b.model).toBe("openrouter/free");expect(b.plugins[0].pdf.engine).toBe("pdf-text");expect(b.provider.max_price.prompt).toBe(0);return new Response(JSON.stringify({choices:[{finish_reason:"stop",message:{content:"OK"}}]}));});await freeCompletion(freeProviders[0],"test",freeDocument("application/pdf","AAAA"),true,false,f as typeof fetch);expect(f).toHaveBeenCalledTimes(1);}finally{vi.unstubAllEnvs();}});
 it("skips unsupported Kilo PDF",async()=>{vi.stubEnv("KILO_API_KEY","test");try{await expect(freeCompletion(freeProviders[1],"test","test",true)).rejects.toThrow("PDF support not verified");}finally{vi.unstubAllEnvs();}});
});
