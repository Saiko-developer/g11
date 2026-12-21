import {afterEach,expect,it,vi} from "vitest";
import {issueVoiceTicket,checkVoiceTicket} from "./voice-ticket";
afterEach(()=>vi.unstubAllEnvs());
it("authorizes only the owner and exact narration, including private follow-ups",()=>{
 vi.stubEnv("NATIVE_CHALK_SIGNING_KEY","a-test-key-that-is-longer-than-32-characters");
 const t=issueVoiceTicket("owner","clip",["စာသင်မယ်","Can"],false,1000)!;
 expect(checkVoiceTicket(t,"owner","Can",1001)).toEqual({shared:false});
 expect(checkVoiceTicket(t,"other","Can",1001)).toBeNull();
 expect(checkVoiceTicket(t,"owner","can",1001)).toBeNull();
 expect(checkVoiceTicket(t,"owner","Can",1000+7200000)).toBeNull();
 expect(checkVoiceTicket("A"+t.slice(1),"owner","Can",1001)).toBeNull();
});
it("supports shared lesson tickets and never invents a signing key",()=>{
 vi.stubEnv("NATIVE_CHALK_SIGNING_KEY","a-test-key-that-is-longer-than-32-characters");
 expect(checkVoiceTicket(issueVoiceTicket("owner","clip",["Can"],true),"owner","Can")).toEqual({shared:true});
 for(const k of ["NATIVE_CHALK_SIGNING_KEY","TUTOR_VOX_SIGNING_KEY","SUPABASE_SERVICE_ROLE_KEY"])vi.stubEnv(k,"");
 expect(issueVoiceTicket("owner","clip",["Can"],true)).toBeUndefined();
});
