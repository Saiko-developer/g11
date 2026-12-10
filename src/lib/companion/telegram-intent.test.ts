import {describe,it,expect} from "vitest";
import {telegramIntent,textbookReference} from "./telegram-intent";
describe("Telegram natural commands",()=>{
 it("daily plan",()=>expect(telegramIntent("ဒီနေ့ ဘာစာလုပ်ရမလဲ။")?.command).toBe("/today"));
 it("weekly report",()=>expect(telegramIntent("ဒီတစ်ပတ် စာလုပ်တာ ဘယ်လိုနေလဲ။")?.command).toBe("/weekly"));
 it("weakness",()=>expect(telegramIntent("ငါ့ရဲ့ အားနည်းချက်တွေ ပြောပြပါ။")?.command).toBe("/progress"));
 it("exam",()=>expect(telegramIntent("စာမေးပွဲဖြေဖို့ ဘယ်နှရက်လိုသေးလဲ။")?.command).toBe("/exam"));
 it("reminder time",()=>expect(telegramIntent("ည ၇ နာရီမှာ သတိပေးပါ။")).toEqual({command:"/remind_on",time:"19:00"}));
 it("disable",()=>expect(telegramIntent("သတိပေးတာ ရပ်လိုက်ပါ။")?.command).toBe("/remind_off"));
 it("normal grammar question",()=>expect(telegramIntent("Explain present perfect tense")).toBeNull());
 it("source reference",()=>expect(textbookReference("Unit 3 Grammar ရှင်းပြပါ။")).toMatchObject({grade:12,unit:3,skill:"grammar",scope:"lesson"}));
});
