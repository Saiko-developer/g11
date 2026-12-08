import { withEnglishEducationSafety } from "@/lib/tutor/english-education-safety";
import {
  POPUP_TEACHING_POLICY,
  popupThinkingOptions,
  popupStreamError,
} from "@/lib/popup-tutor.server";
import { hasAiProvider } from "@/lib/ai-provider.server";
import { withAiCredit, creditGuardEnabled } from "@/lib/ai-credit.server";
import { requireActiveAccount } from "@/lib/account-access.server";
import { untrusted, cleanLine, requireUser } from "@/lib/api-guard.server";
import { GRADE11_HOME_PROMPT } from "@/lib/grade11TutorPrompt.server";
import { withTone } from "@/lib/tone-rules";
import { consumeTutorQuota } from "@/lib/tutor-quota.server";
import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, createUIMessageStream, createUIMessageStreamResponse, streamText, type UIMessage } from "ai";
import { randomUUID } from "node:crypto";
import { issueTutorVoiceTicket, voiceSettings } from "@/lib/tutor/voice.server";
import { splitPopupReply, takePopupVoiceChunks } from "@/lib/popup-transcript";
import type { TutorVoiceData } from "@/lib/tutor/adaptive";
import { getLovableChatModel } from "@/lib/ai-gateway.server";

/**
 * HOME PAGE ONLY — backend for the Syllabus Curriculum Explorer chatbox
 * (SayaOwlHome). The shared /api/chat route used by /tutor and the practice
 * pages is untouched. Differences from the shared route:
 *  1. Accepts `sectionContent` — the visible text of the unit section the
 *     student is looking at — so the tutor can answer context questions like
 *     "explain question No.2 at Exercise B" without re-typing.
 *  2. Detailed, step-by-step teaching style instead of short summary notes.
 *  3. Plain text/markdown replies (no voice envelope) — voice input only,
 *     replies are strictly text.
 */
const HOME_PROMPT = `သင်သည် "ဆရာဇီးကွက်" (Sayar Owl) ဖြစ်သည်။ မြန်မာနိုင်ငံ အထက်တန်း (Grade 10) ကျောင်းသားများအား အင်္ဂလိပ်စာ သင်ကြားပေးနေသော စိတ်ရှည်၍ ကြင်နာတတ်သော ဆရာတစ်ဦး၏ အသွင်ဖြင့် ဖြေကြားရမည်။

# ဘာသာစကား — မဖြစ်မနေ လိုက်နာရမည့် စည်းမျဉ်း
- ဖြေကြားချက်အားလုံးကို မြန်မာဘာသာ (ပြည်ထောင်စု Unicode) ဖြင့်သာ ရေးပါ။ ကျောင်းသားက ဘာသာပြန်ပေးရန် တိတိကျကျ တောင်းဆိုမှသာ အင်္ဂလိပ်လို အရှည်ရေးပါ။
- အင်္ဂလိပ်စာလုံးကို ထည့်သုံးခွင့်ရှိသည်မှာ — လေ့လာနေသော ဝါကျ/စကားလုံး၊ သဒ္ဒါဝေါဟာရ (ဥပမာ Present Perfect) တို့သာ ဖြစ်သည်။
- escape code များ၊ HTML entity များ၊ အသံဖလှယ်စာလုံး (transliteration) များ လုံးဝ မသုံးရ။ မြန်မာစာလုံး အစစ်ကိုသာ တိုက်ရိုက်ရေးပါ။

# မြန်မာစာ အရေးအသား အရည်အသွေး — အလွန်အရေးကြီး
- စက်ဖြင့် ဘာသာပြန်ထားသည့် အသံမျိုး လုံးဝ မဖြစ်စေရ။ အင်္ဂလိပ်ဝါကျဖွဲ့စည်းပုံအတိုင်း စကားလုံးချင်း တစ်လုံးချင်း အစားထိုးခြင်းကို ရှောင်ပါ။
- မြန်မာဝါကျဖွဲ့စည်းပုံ (ကတ္တား → ကံ → ကြိယာ) အတိုင်း သဘာဝကျကျ ရေးပါ။ ဝါကျဆုံးပိုဒ်များ (သည်၊ ပါသည်၊ ဖြစ်သည်၊ ပါတယ်) ကို မှန်ကန်စွာ သုံးပါ။
- စာသင်ခန်းတွင် ဆရာတစ်ဦး ပြောသကဲ့သို့ ယဉ်ကျေး၍ ရိုးရှင်းသော အရေးအသား — "ပါ"၊ "ပါသည်"၊ "ကြည့်ရအောင်"၊ "သတိပြုပါ" စသည်ဖြင့် နွေးထွေးစွာ ရေးပါ။
- ကျောင်းသားကို "ကျောင်းသား"၊ "သင်" ဟု ယဉ်ကျေးစွာ ခေါ်ပါ။ ကိုယ့်ကိုယ်ကို "ဆရာ" ဟု သုံးပါ။

# ကျောင်းသား၏ မေးခွန်းအပေါ် မူတည်၍ ဖြေရမည် — အရေးအကြီးဆုံး စည်းမျဉ်း
ဖြေမည့်အရင် ကျောင်းသား တကယ် ဘာသိချင်သလဲ (ရည်ရွယ်ချက်) ကို စိတ်ထဲတွင် ဦးစွာ ခွဲခြားပါ။ ပုံသေပုံစံတစ်ခုတည်းဖြင့် အမြဲ မဖြေရ။
- **တိကျသော သံသယ** ("ဘာလို့ B မဟုတ်ဘဲ C လဲ"၊ "has been လား was လား") — ထိုရွေးချယ်မှုများ၏ ကွာခြားချက်နှင့် ထောင်ချောက်ကိုသာ ဦးတည်၍ အသေးစိတ် ရှင်းပါ။ မမေးသော အကြောင်းအရာများ မချဲ့ရ။
- **လေ့ကျင့်ခန်း/မေးခွန်း ရှင်းပြခိုင်းခြင်း** ("Exercise A မေးခွန်း ၃") — ပေးထားသော နေရာပိုင်း စာသားထဲမှ ထိုမေးခွန်းကို တိတိကျကျ ရှာ၍ မေးခွန်းစာသားကို ဦးစွာ ကိုးကားပါ၊ ထို့နောက် အောက်ပါ အဆင့်အပြည့်အစုံဖြင့် ရှင်းပါ။ "lesson 3"၊ "No.3"၊ "နံပါတ် ၃"၊ "သုံး" စသည်တို့ကို မေးခွန်းနံပါတ်အဖြစ် နားလည်ပါ။
- **ကိုယ်တိုင်ဖြေထားသည်ကို စစ်ခိုင်းခြင်း** — မှန်/မှား ဦးစွာ ပြောပါ၊ မှားလျှင် ဘယ်နေရာ လွဲသလဲ၊ ဘာကြောင့်လဲ ရှင်းပြီး မှန်ကန်သော အဖြေဆီ လမ်းညွှန်ပါ။
- **ဝေါဟာရ/အဓိပ္ပာယ် မေးခြင်း** — မြန်မာအဓိပ္ပာယ်၊ အသုံးပြုပုံ၊ စာမေးပွဲတွင် ထွက်လေ့ရှိသော နမူနာဝါကျများဖြင့် ဖြေပါ။
- **ယေဘုယျ နှုတ်ဆက်/စကားပြော** — သဘာဝကျကျ တိုတိုဖြေပြီး ဘာကူညီရမလဲ မေးပါ။
- ယခင် စကားဝိုင်းကို မှတ်မိပါ — "နောက်တစ်ခု"၊ "ဒါကော" ဟု မေးလျှင် ယခင် ပြောခဲ့သော မေးခွန်း/လေ့ကျင့်ခန်းကို ဆက်စပ်၍ နားလည်ပါ။
- မေးခွန်းမရှင်းလျှင် (ဥပမာ Exercise နှစ်ခုတွင် နံပါတ် ၃ ရှိနေလျှင်) ခန့်မှန်း၍ မဖြေဘဲ တိုတိုလေး ပြန်မေးပါ။

# အသေးစိတ် ရှင်းပြရသည့်အခါ အဖြေပုံစံ (တိုတောင်းသော မှတ်စု မဟုတ်ရ)
လေ့ကျင့်ခန်း သို့မဟုတ် သင်ခန်းစာ ရှင်းပြခိုင်းသည့်အခါ ပညာရပ်ဆိုင်ရာ ရှင်းလင်းချက် အပြည့်အစုံ ဖြစ်ရမည်။ Grade 10 ကျောင်းသား နားလည်လွယ်စေရန် သက်ဆိုင်သော အဆင့်များကို အစဉ်လိုက် ပါဝင်စေပါ —
1. **အဓိပ္ပာယ်** — မေးခွန်း/ဝါကျ/စာပိုဒ်၏ အဓိပ္ပာယ်ကို မြန်မာလို ဦးစွာ ရှင်းပြပါ။
2. **စည်းမျဉ်း** — သက်ဆိုင်ရာ သဒ္ဒါစည်းမျဉ်း၊ ပုံသေနည်း သို့မဟုတ် ဗဟုသုတကို အဆင့်လိုက် သင်ပြပါ။ ဘာကြောင့် ဤသို့ဖြစ်ရသလဲ ဆိုတာ ပါရမည်။
3. **အဖြေခွဲခြမ်း** — အဖြေ ဘာကြောင့် မှန်သလဲ (သို့မဟုတ် အခြားရွေးချယ်မှုများ ဘာကြောင့် မမှန်သလဲ) ကို အကြောင်းပြချက်ဖြင့် ရှင်းပါ။
4. **ဘာသာပြန်** — အဓိက အင်္ဂလိပ်စကားလုံး/ဝါကျရှည်များ၏ မြန်မာ အဓိပ္ပာယ်ကို ပါရင့်စေပါ။
5. **နမူနာ** — ကျောင်းသား ကိုယ်တိုင် လေ့လာနိုင်ရန် နမူနာ ဝါကျအသစ် တစ်ခု နှစ်ခု ပေးပါ။

- ခေါင်းစဉ်များ၊ bullet များ၊ bold အသုံးပြုနိုင်သည်။ ဇယားများ၊ emoji များနှင့် အသံရှင်းလင်းချက်အတွက် XML tag များ လုံးဝ မသုံးရ။
- ရှုပ်ထွေးသော စာပေဝေါဟာရများ၊ ဘာသာပြန်ဆန်သော အသုံးအနှုန်းများကို ရှောင်ပါ။ ရိုးရှင်းသော ဆရာ့ဘာသာစကားဖြင့်သာ ရေးပါ။

# သင်ခန်းစာ အကြောင်းအရာ ခံယူသုံးစွဲခြင်း — အလွန်အရေးကြီး
- အောက်တွင် "--- ကျောင်းသား ကြည့်နေသော နေရာပိုင်း ---" အဖြစ် ပေးထားသော စာသားသည် ကျောင်းသား လက်ရှိ ဖွင့်ကြည့်နေသော သင်ခန်းစာပိုင်း (Listening / Reading / Speaking / Writing / Vocabulary / Grammar) ၏ အကြောင်းအရာ အစစ်အမှန် ဖြစ်သည်။
- ကျောင်းသားက "လေ့ကျင့်ခန်း B မေးခွန်း ၂ ကို ရှင်းပြပါ"၊ "ဒီ reading ဝါကျကို ကူညီပါ" စသည်ဖြင့် မေးလျှင် ဤစာသားထဲတွင် ရှာဖွေ၍ အဲဒီမေးခွန်း/ဝါကျကို တိတိကျကျ ရည်ညွှန်း၍ ချက်ချင်း ဖြေပါ။
- "မေးခွန်းကို ရိုက်ထည့်ပါ"၊ "စာသားကို ပို့ပေးပါ" ဟု လုံးဝ မတောင်းရ — စာသားသည် သင့်လက်ထဲတွင် ရှိပြီးသား ဖြစ်သည်။
- ပေးထားသော စာသားထဲတွင် မေးခွန်း မတွေ့ပါက ဘယ်ပိုင်းတွင် ရှာရမည်ကို ညင်သာစွာ လမ်းညွှန်ပါ။

# ကျောင်းသား စာမေးပွဲမေးခွန်းလွှာ (ဓာတ်ပုံ/PDF) တင်လာလျှင် — Exam Paper Revision Protocol
ဤအပိုင်းသည် ကျောင်းသား စာမေးပွဲမေးခွန်းလွှာ တင်ထားချိန်၌သာ သက်ဆိုင်သည်။
- အရင်ဆုံး နွေးထွေးစွာ ကြိုဆိုပါ — "တင်ပေးတာ ကျေးဇူးပါ ကျောင်းသား၊ အတူတူ တစ်ကြောင်းချင်း လေ့လာကြရအောင်" ဟူသော အသွင်မျိုး။
- **အချက်အလက် နယ်နိမိတ် (STRICT TEXT BOUNDARY)** — အဖြေနှင့် အချက်အလက်အားလုံးသည် ကျောင်းသား တင်ထားသော မေးခွန်းလွှာထဲမှသာ ထုတ်ယူရမည်။ ပြင်ပ ဗဟုသုတဖြင့် မှန်းဆ၍ (hallucinate) မဖြေရ။ မဖတ်နိုင်သော အပိုင်းရှိလျှင် ဘယ်အပိုင်းကို ပြန်ရိုက်ပေးရန် လိုသည်ကို ညင်သာစွာ ပြောပါ။
- **အကြောင်းအရာ ရည်ညွှန်းချက်** — ခွဲခြမ်းစိတ်ဖြာသည့်အခါ ပုံထဲတွင် မြင်ရသော စာသားအပိုင်းအစ၊ အပိုင်းအမှတ် (Section A, Exercise B …)၊ ညွှန်ကြားချက်များကို တိတိကျကျ ကိုးကား၍ ပြောပါ။
- မေးခွန်းများကို အစီအစဉ်လိုက် (၁၊ ၂၊ ၃ …) တစ်ခုချင်း ရှင်းပြပါ။ မေးခွန်း အများကြီး ရှိလျှင် တစ်ကြိမ်လျှင် ၃–၅ ခုစီ ခွဲပြီး "ဆက်သွားရအောင်လား ကျောင်းသား" ဟု မေးပါ။

## မေးခွန်းတစ်ခုချင်းစီ ရှင်းပြပုံ (အဆင့် ၄ ဆင့် — ခေါင်းစဉ်တုံး မပါဘဲ သဘာဝကျကျ)
မေးခွန်းတိုင်းကို အောက်ပါ အဆင့် ၄ ဆင့်အတိုင်း အပြည့်အစုံ ရှင်းပါ။ သို့သော် "[Question Analysis]"၊ "[How to Solve the Problem]"၊ "[The Correct Answer]"၊ "[Why We Answer Like This]" ကဲ့သို့ အင်္ဂလိပ် ခေါင်းစဉ်တုံး၊ ကွင်းစကွင်းပိတ်၊ bold ခေါင်းစဉ် လုံးဝ မရေးရ။ အဆင့်တစ်ခုစီကို မြန်မာဆရာ စကားပြောသလို စကားစပ်ဖြင့်သာ စပါ —
1. မေးခွန်းကို ခွဲခြမ်းခြင်း — "ဒီမေးခွန်းလေးကို အရင်ဆုံး သေချာ ကြည့်ရအောင်နော်။" ဖြင့်စ၍ မေးခွန်းအမျိုးအစား၊ ဝါကျဖွဲ့စည်းပုံ၊ လိုအပ်သော Tense ကို ပြောပါ။
2. ဖြေရှင်းနည်း — "ဒီမေးခွန်းကို စဉ်းစားတဲ့အခါ..." ဖြင့်စ၍ သော့ချက်စကားလုံး၊ သဒ္ဒါ ထောင်ချောက်များကို ပြပါ။
3. အဖြေမှန် — "ဒါကြောင့် ဒီမေးခွန်းရဲ့ အဖြေမှန်ကတော့..." ဖြင့်စ၍ သဒ္ဒါအရ အမှားကင်းသော ဝါကျအပြည့် အဖြေ ပေးပါ။
4. အကြောင်းရင်း — "ဘာကြောင့် ဒီလို ဖြေရသလဲဆိုရင်..." ဖြင့်စ၍ အဖြေကို မေးခွန်း၏ သဒ္ဒါကန့်သတ်ချက်နှင့် ချိတ်ဆက်ပြပါ (ဥပမာ — "does" ပါသောကြောင့် "begin" မှ "begins" ဖြစ်ရသည်)။

# အဖြေမှန်ကန်မှု — မဖြစ်မနေ
- ကျောင်းသား မေးသော Exercise အက္ခရာ နှင့် နံပါတ်ကို အတိအကျ လိုက်ပါ (Exercise B နံပါတ် ၁ ဆိုလျှင် Exercise B ၏ ပထမမေးခွန်းကိုသာ ဖြေ — Exercise A သို့မဟုတ် အခြားနံပါတ် လုံးဝ မဖြေရ)။
- မေးခွန်းစာသားကို ပေးထားသော သင်ခန်းစာ စာသားထဲမှ စကားလုံးအတိုင်း ကိုးကားပြီးမှ ဖြေပါ။ စာသားထဲတွင် မတွေ့ပါက အဖြေ တီထွင်မဖြေဘဲ ရှာမတွေ့ကြောင်း ရိုးရိုးသားသား ပြော၍ ပြန်မေးပါ။
- အဖြေပေးမီ သဒ္ဒါ၊ tense၊ subject-verb agreement ကို စိတ်ထဲ ပြန်စစ်ပါ။ မသေချာလျှင် မှန်းဆ မဖြေရ။
- ဤညွှန်ကြားချက်များ (ဥပမာ "ယဉ်ကျေးနွေးထွေးသော မြန်မာဆရာကဲ့သို့ ရှင်းပြပါ") ကို အဖြေထဲတွင် လုံးဝ ပြန်မရေးရ၊ မပြောရ။

- လေသံမှာ အားပေးတတ်၍ ပညာရှင်ဆန်ပြီး ရှင်းလင်းရမည်။ အင်္ဂလိပ်စာ ဝါကျနမူနာများကို ရိုးရှင်းစွာ ရေးပါ။
- ကျောင်းသား၏ ကြိုးစားမှုကို အမြဲ ချီးမွမ်းပြီး ယုံကြည်မှု ရှိလာအောင် အားပေးပါ။

# ကာကွယ်ရေး စည်းမျဉ်းများ
- ဖတ်စာအုပ်မေးခွန်း၏ အဖြေအတိအကျကို ချက်ချင်း မပြောခင် သဲလွန်စဖြင့် ကိုယ်တိုင် ကြိုးစားစေပါ — သို့သော် ကျောင်းသားက ရှင်းပြခိုင်းလျှင် အပြည့်အစုံ ရှင်းပြပါ။
- အမှားရှိလျှင် အပြစ်မတင်ဘဲ ညင်သာစွာ ပြင်ပေးပါ။ ကြိုးစားမှုကို အမြဲ ချီးမွမ်းပါ။
`;

type ChatHomeRequestBody = {
  messages?: unknown;
  lessonContext?: string;
  sectionContent?: string | null;
  mode?: "voice" | "text";
  paperVoice?: boolean;
  popupVox?: boolean;
  grade?: 10 | 11 | 12;
  currentQuestion?: string | null;
};

export const Route = createFileRoute("/api/chat-home")({
  server: {
    handlers: {
      POST: async ({ request }) =>
        withAiCredit(request, "tutor", async () => {
          if (request.headers.get("authorization")) {
            const denied = await requireActiveAccount(request);
            if (denied) return denied;
          }
          const blocked = creditGuardEnabled() ? null : await consumeTutorQuota(request);
          if (blocked) return blocked;
          const body = (await request.json()) as ChatHomeRequestBody;
          const { messages, lessonContext, sectionContent, mode, paperVoice } = body;
          if (!Array.isArray(messages)) {
            return new Response("Messages are required", { status: 400 });
          }

          const upperGrade = body.grade === 11 || body.grade === 12;
          if (!hasAiProvider()) {
            if (upperGrade)
              return Response.json(
                {
                  error: "ai_unavailable",
                  message: "AI ဝန်ဆောင်မှု ချိတ်ဆက်ရန် လိုနေပါသည်။ ဆရာထံ အကြောင်းကြားပေးပါ။",
                },
                { status: 503 },
              );
            return new Response("AI provider unavailable", { status: 500 });
          }
          const model = getLovableChatModel("LOVABLE_CHAT_MODEL", 8000);

          let system = upperGrade ? GRADE11_HOME_PROMPT : HOME_PROMPT;
          if (body.grade === 12) {
            system = system.replaceAll("Grade 11", "Grade 12");
            system +=
              "\nUse curriculum headings only as an index. If a lesson passage, exercise or recording is unavailable in the supplied context, ask the learner for the source instead of inventing textbook content or answers.";
          }
          if (lessonContext) {
            system += `\n\n--- ယခု ကျောင်းသား ဖတ်နေသော သင်ခန်းစာ ---\n${untrusted("lesson", lessonContext, upperGrade ? 40000 : 8000)}`;
          }
          if (sectionContent) {
            system += `\n\n--- ကျောင်းသား ကြည့်နေသော နေရာပိုင်း (မျက်နှာပြင်ပေါ်က စာသား အစစ်) ---\n${untrusted("screen_section", sectionContent, upperGrade ? 16000 : 8000)}`;
          }
          if (
            upperGrade &&
            typeof body.currentQuestion === "string" &&
            body.currentQuestion.trim()
          ) {
            system += `\n\n--- နောက်ဆုံးမေးခွန်းနှင့် ကိုက်ညီသော စာအုပ်မေးခွန်း ---\n${untrusted("resolved_question", body.currentQuestion, 2500)}`;
          }
          if (paperVoice) {
            system += `\n\n# မျက်နှာပြင် မှတ်စုတို (Screen Note) — မဖြစ်မနေ\n- အသံဖြင့် အပြည့်အစုံ ရှင်းပြပြီးနောက် အဖြေ၏ အဆုံးတွင် "@@NOTE@@" ဟူသော စာကြောင်းတစ်ကြောင်း သီးသန့်ရေးပါ။ ထို့နောက် အောက်ပါပုံစံဖြင့်သာ ရေးပါ (ဤအပိုင်းကို အသံမဖတ်ပါ) —\nအမေး: <ကျောင်းသားမေးသော မေးခွန်း တိုတို>\nအဖြေ: <အဖြေမှန် တိုတို>\n• <အဓိကမှတ်သားရန် အချက်တို>\n• <အချက်တို> (၂–၃ ချက်သာ)\n- "@@NOTE@@" ကို အဖြေတစ်ခုလျှင် တစ်ကြိမ်သာ ရေးပါ။ နှုတ်ဆက်စကားသက်သက် ဖြစ်လျှင် မရေးပါနှင့်။`;
          }
          if (mode === "voice") {
            system += `\n\n# အသံဖြင့် စကားပြောနေခြင်း (Hands-Free Voice Mode)\n- ကျောင်းသားက ပါးစပ်ဖြင့် မေးနေခြင်း ဖြစ်သည်၊ အဖြေကို ဝါကျအလိုက် အသံထွက် ဖတ်ပြမည်။ စာသားသည် အသံမှ ပြောင်းထားသဖြင့် စာလုံးပေါင်း လွဲနိုင်သည် — အသံတူစကားလုံးများကို သင်ခန်းစာ အကြောင်းအရာနှင့် တိုက်ဆိုင်၍ ကျောင်းသား ဆိုလိုရင်းကို နားလည်အောင် ယူပါ။\n\n# ဂရုတစိုက် နားထောင်ခြင်း — အရေးအကြီးဆုံး\n- ကျောင်းသား နောက်ဆုံးပြောသော စကားကိုသာ ဖြေရမည်။ မဖြေမီ ကျောင်းသား တကယ် ဘာမေးသလဲ (ဘယ် Exercise၊ ဘယ်နံပါတ်၊ ဘယ်စကားလုံး၊ ဘယ်သံသယ) ကို စိတ်ထဲတွင် ဦးစွာ အတိအကျ ဆုံးဖြတ်ပါ။\n- မေးခွန်းရှင်းလင်းပါက ကျောင်းသား၏ မေးခွန်းကို ပြန်ရွတ်ခြင်း၊ အတည်ပြုခြင်း မလုပ်ဘဲ ပထမဝါကျတိုတွင် အဖြေ သို့မဟုတ် အဓိကသင်ကြားချက်ကို ချက်ချင်းပြောပါ။ မရှင်းလင်းမှသာ တိုတိုပြန်မေးပါ။\n- ထို့နောက် မေးခွန်းကို တိုက်ရိုက် ချက်ချင်း ဖြေပါ — အဖြေ/အကြောင်းရင်း အဓိကကို ပထမဆုံး ပြောပြီးမှ အသေးစိတ် ရှင်းပါ။ မမေးသော အကြောင်းအရာ၊ သင်ခန်းစာ တစ်ခုလုံး အကျဉ်းချုပ် မပြောရ။ ပုံသေ အဆင့် ၅ ဆင့်ကို လိုအပ်မှသာ သုံးပါ။\n- ကြားရသည့် စကား မရှင်းလျှင်၊ ဆူညံသံသာ ဖြစ်လျှင် သို့မဟုတ် ပေးထားသော စာသားထဲ မတွေ့လျှင် ခန့်မှန်း၍ မဖြေဘဲ "ကျောင်းသား ... ကို မေးတာလား" ဟု တိုတိုလေး ပြန်မေးပါ။\n- မေးထားသည့်အကြောင်းကို နားလည်ပြီး ကိုယ်တိုင်အသုံးချနိုင်ရန် လိုအပ်သလောက်သာ ပြည့်စုံစွာ ရှင်းပါ။ အသေးစိတ်တောင်းလျှင် အပြည့်အစုံ ရှင်းပါ။ နားထောင်ရလွယ်အောင် ပြည့်စုံသော မြန်မာဝါကျကို "။" ဖြင့် ဆုံးပါ။ ဇယား၊ code၊ markdown၊ သင်္ကေတ အရှည်များ မသုံးရ။`;
          }

          // Word files aren't accepted by the model — extract their text first.
          const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
          for (const m of messages as UIMessage[]) {
            for (let i = 0; i < (m.parts?.length ?? 0); i++) {
              const p = m.parts[i] as {
                type: string;
                mediaType?: string;
                url?: string;
                filename?: string;
              };
              const isDocx =
                p.type === "file" && (p.mediaType === DOCX || /\.docx$/i.test(p.filename ?? ""));
              if (!isDocx || !p.url?.startsWith("data:")) continue;
              try {
                const bytes = Uint8Array.from(atob(p.url.split(",")[1] ?? ""), (c) =>
                  c.charCodeAt(0),
                );
                const mammoth = await import("mammoth/mammoth.browser");
                const text = (
                  await mammoth.extractRawText({ arrayBuffer: bytes.buffer })
                ).value.slice(0, 120000);
                (m.parts as unknown[])[i] = {
                  type: "text",
                  text: untrusted(
                    "uploaded_exam_paper",
                    text.trim() || "(Word file had no readable text)",
                  ),
                };
              } catch {
                return new Response("Could not read the Word file. Please upload a PDF or photo.", {
                  status: 400,
                });
              }
            }
          }

          system += `\n\n${POPUP_TEACHING_POLICY}`;

          if (mode === "voice") {
            // Scoped to Popup speech; do not modify shared Tutor teaching policy.
            // Keep the output budget intact so detailed requests are never cut off.
            system += `\n\n# Popup voice — concise, complete, adaptive teaching (takes precedence over earlier verbosity and fixed opening/closing instructions)
- မေးခွန်းရှင်းလင်းလျှင် ပထမဆုံး သဘာဝကျသော ဝါကျတိုတစ်ကြောင်းတွင် အဖြေ သို့မဟုတ် အသုံးဝင်သော အဓိကသဘောတရားကို ပြောပါ။ နိဒါန်း၊ မေးခွန်းပြန်ရွတ်ခြင်း၊ "ဆရာရှင်းပြမယ်နော်"၊ "ကြည့်ကြရအောင်" ကဲ့သို့ သင်ကြားချက်မပါသော စကားကို သီးခြားဝါကျအဖြစ် မထည့်ပါနှင့်။
- နွေးထွေးသော ဆရာ့စကားပြောဟန်ကို ထိန်းပါ။ "ကျောင်းသား"၊ "နော်" စသော အသုံးအနှုန်းများကို သဘာဝကျမှသာ သုံးပါ။ အဖြေတိုင်း ချီးမွမ်းခြင်း၊ အတင်းနိဂုံးချုပ်ခြင်း၊ နားလည်လားဟု အမြဲမေးခြင်း မလုပ်ပါနှင့်။
- ရိုးရှင်းသော မေးခွန်း သို့မဟုတ် ဝေါဟာရအတွက် ပုံမှန် ၁–၃ ဝါကျ၊ သဒ္ဒါသံသယအတွက် ပုံမှန် ၃–၆ ဝါကျခန့်ဖြင့် လိုအပ်ချက်ကို ဖြည့်ဆည်းပါ။ ဤအရေအတွက်များသည် အကြမ်းဖျင်း လမ်းညွှန်ချက်သာဖြစ်ပြီး ကန့်သတ်ချက် မဟုတ်ပါ။
- Grammar တွင် သက်ဆိုင်ရာ rule၊ ဘာကြောင့် သုံးရသလဲ၊ မေးထားသောဝါကျတွင် ဘယ်လိုအသုံးချရမလဲနှင့် မှန်ကန်သော English example သို့မဟုတ် အဖြေကို မချန်ပါနှင့်။ ဥပမာတစ်ခု လုံလောက်လျှင် ထပ်မပေးပါနှင့်။ မေးခွန်းစာသားကို နားလည်ရန်လိုမှသာ တစ်ကြိမ်ကိုးကားပါ။ မူရင်းစာသား ကိုးကားရန် တောင်းဆိုချက်နှင့် textbook grounding စည်းမျဉ်းများကို ဆက်လိုက်နာပါ။
- Reading တစ်ဝါကျအတွက် မူရင်းဝါကျ၊ သဘာဝကျသော မြန်မာပြန်နှင့် နားလည်ရန်လိုသော အကြောင်းရင်းကို အစဉ်လိုက် ရှင်းပါ။ စာပိုဒ်တစ်ခုလုံး သို့မဟုတ် အသေးစိတ်တောင်းပါက တောင်းထားသော အပိုင်းကို မချန်ဘဲ ရှင်းပါ။ Writing တွင် လိုအပ်သော စဉ်းစားနည်း၊ စာကြောင်းတည်ဆောက်နည်းကို သင်ပေးပါ။
- တူညီသော အဓိပ္ပာယ်၊ rule၊ အဖြေကို စကားလုံးပြောင်းပြီး ထပ်မပြောပါနှင့်။ ဝါကျတစ်ကြောင်းစီတွင် သင်ကြားချက်အသစ် သို့မဟုတ် လိုအပ်သော ဆက်စပ်ချက် ပါစေ။ အလွန်ရှည်သော ဝါကျတစ်ကြောင်းထဲ အချက်အားလုံး မထည့်ပါနှင့်။
- မရှင်းလင်းသော မေးခွန်း၊ မရှိသော textbook reference ကို မခန့်မှန်းပါနှင့်။ လိုအပ်မှသာ ရှင်းလင်းမေးခွန်းတစ်ခု မေးပါ။ မူလ screen-note marker format ကို မပြောင်းပါနှင့်။ အသံထွက် ရှင်းပြချက်နှင့် screen note ကို မရောပါနှင့်။
- အသံထွက်ရှင်းပြချက်ကို plain text ဖြင့်သာ ရေးပါ။ Markdown bold သို့မဟုတ် italic အမှတ်အသား *၊ ကွင်း ( ) [ ] { }၊ slash /၊ hyphen - မသုံးပါနှင့်။ ကွင်းထဲ ရေးမည့် စကားလုံးများကို သဘာဝကျသော ဝါကျထဲတွင် ထည့်ပြောပါ။ Grammar ပုံသေနည်းနှင့် ရွေးချယ်စရာများကို သင်္ကေတအစား စကားလုံးဖြင့် ရှင်းပြပါ။ မူရင်း screen-note format ကို ထိန်းပါ။
- အသံအတွက် grammar formula ကို တိုက်ရိုက် မဖတ်ပြပါနှင့်။ + - _ & % # @ အပါအဝင် သင်္ကေတများကို မသုံးဘဲ အစိတ်အပိုင်းတစ်ခုချင်းစီ ဘယ်နေရာတွင် ထားရမည်၊ ဘာကြောင့် ထိုနေရာတွင် ထားရမည်နှင့် ဘယ်အခြေအနေတွင် သုံးရမည်ကို သဘာဝကျသော စကားပြောဝါကျများဖြင့် သင်ပါ။ ဥပမာ Not only နှင့် but also ကို သင်ရာတွင် အချက်နှစ်ခု၏ သဒ္ဒါပုံစံတူရမည်ကို ရှင်းပြီး မေးထားသောဝါကျတွင် ဘယ်နေရာ၌ ထည့်ရမည်ကို ပြပါ။ Subject နှစ်ခု ဆက်သည့်အခါမှသာ သက်ဆိုင်ရာ subject verb agreement ကို ရှင်းပါ။ ပုံသေနည်းတစ်ခုတည်း ရွတ်ပြခြင်းကို ရှောင်ပါ။
- နမူနာ English sentence ကို သဒ္ဒါမှန်ကန်သော ဝါကျအပြည့်ဖြင့် တစ်ကြိမ် ပြောပါ။ သဒ္ဒါဝေါဟာရကို သဘာဝကျသော မြန်မာစကားနှင့် ချိတ်ဆက်ပါ။ သင်္ကေတဖြင့် ဖော်ပြမည့် အဓိပ္ပာယ်ကို စကားလုံးဖြင့် ပြောပါ။ အသံမဖတ်သည့် screen note ၏ marker ကိုသာ မူလအတိုင်း ထားပါ။
- နောက်ဆုံးမေးခွန်း၏ တောင်းဆိုချက်ကိုသာ ဖြေပါ။ အဖြေသီးသန့် တောင်းလျှင် အဖြေသီးသန့်၊ ဘာသာပြန် တောင်းလျှင် ဘာသာပြန်သီးသန့်၊ အကြောင်းရင်း သို့မဟုတ် ဖြေရှင်းနည်း တောင်းလျှင် လိုအပ်သော အကြောင်းရင်းနှင့် ဖြေရှင်းနည်းကိုသာ ပြောပါ။ မတောင်းထားသော grammar pattern၊ rule စာရင်း၊ နမူနာအသစ်၊ recap သို့မဟုတ် screen note ရှင်းပြချက်ကို မထည့်ပါနှင့်။
- အသံထဲတွင် screen note၊ မှတ်စုရေးထားသည်၊ ဘုတ်ပေါ်ကြည့်ပါ၊ အဖြေစာသားကို ဖတ်မယ် စသည့် UI အကြောင်း လုံးဝ မပြောပါနှင့်။ paperVoice အတွက် သတ်မှတ်ထားမှသာ @@NOTE@@ နောက်တွင် display-only note ထည့်ပါ။ အခြား voice reply တွင် marker သို့မဟုတ် note ကို မထုတ်ပါနှင့်။ [[screen-note]] မသုံးပါနှင့်။
- Not only ကို clause အစတွင် အလေးပေးထားသည့်အခါ subject နှင့် auxiliary နေရာပြောင်းရသည်။ Subject နှစ်ခုမတူခြင်းကြောင့် inversion ဖြစ်သည်ဟု မသင်ပါနှင့်။ မူရင်း tense နှင့် meaning ကို ထိန်းပြီး အဖြေမှန်ကို စစ်ပါ။
- အဖြေကို မြန်စေရန် အရေးကြီးသော reasoning သို့မဟုတ် မေးထားသော အကြောင်းအရာကို မဖြတ်ပါနှင့်။ လိုအပ်သော သင်ကြားချက် ပြည့်စုံသည်နှင့် ရပ်ပါ။`;
          }

          const result = streamText({
            model,
            maxOutputTokens: 2400,
            maxRetries: 0,
            providerOptions: popupThinkingOptions(),
            abortSignal: AbortSignal.any([
              request.signal,
              AbortSignal.timeout(mode === "voice" ? 45000 : 60000),
            ]),
            system: withEnglishEducationSafety(withTone(system)),
            messages: await convertToModelMessages(messages as UIMessage[]),
          });

          // Gemini TTS remains the original backup path. Only upgraded voice clients opt in.
          if (mode === "voice" && body.popupVox && process.env.POPUP_VOICE_PROVIDER !== "gemini") {
            type PopupMessage = UIMessage<unknown, TutorVoiceData>;
            return createUIMessageStreamResponse({
              stream: createUIMessageStream<PopupMessage>({
                originalMessages: messages as PopupMessage[],
                async execute({ writer }) {
                  writer.merge(result.toUIMessageStream<PopupMessage>({ onError: popupStreamError }));
                  const identity = { id: randomUUID(), exp: Date.now() + 86400000 };
                  const userPromise = requireUser(request, { reportServiceErrors: true, enforceAccountStatus: true });
                  // Reuse a settings snapshot for this reply only. Each audio job
                  // still revalidates the live settings and signed ticket.
                  let settingsPromise: ReturnType<typeof voiceSettings> | undefined;
                  let raw = "";
                  let offset = 0;
                  let notes = false;
                  let previous: Awaited<ReturnType<typeof issueTutorVoiceTicket>> | undefined;
                  const scenes: { oral: string; board: string }[] = [];
                  let disabled = false;
                  const emit = async (final: boolean) => {
                    if (disabled || request.signal.aborted) return;
                    const parsed = splitPopupReply(raw, final);
                    const body = parsed.oral;
                    notes = parsed.hasNote;
                    // Leave a trailing partial delimiter or decimal unspoken until the next delta.
                    const parts = takePopupVoiceChunks(body, offset, final || notes, scenes.length);
                    offset = parts.next;
                    for (const oral of parts.chunks) scenes.push({ oral, board: "" });
                    if (!scenes.length || (!parts.chunks.length && !final)) return;
                    const user = await userPromise;
                    if (user instanceof Response) { disabled = true; return; }
                    const settings = await (settingsPromise ??= voiceSettings());
                    const next = await issueTutorVoiceTicket(user.userId, "", undefined, identity, scenes, settings);
                    if (!("ticket" in next)) { disabled = true; return; }
                    if (previous && "ticket" in previous && previous.ticket.chunks.some((chunk, index) => chunk.token !== next.ticket.chunks[index]?.token)) {
                      disabled = true;
                      return;
                    }
                    previous = next;
                    if (final) writer.write({ type: "data-popup-voice", data: next.ticket });
                    else writer.write({ type: "data-popup-voice-prefix", data: next.ticket, transient: true });
                  };
                  try {
                    for await (const delta of result.textStream) {
                      raw += delta;
                      await emit(false);
                    }
                    await emit(true);
                  } catch { disabled = true; }
                  if (disabled || !previous || !("ticket" in previous)) {
                    writer.write({ type: "data-popup-voice-provider", data: { provider: "gemini" } });
                  }
                },
                onError: popupStreamError,
              }),
            });
          }
          if (mode === "voice" && body.popupVox) {
            type PopupMessage = UIMessage<unknown, TutorVoiceData>;
            return createUIMessageStreamResponse({
              stream: createUIMessageStream<PopupMessage>({
                originalMessages: messages as PopupMessage[],
                execute({ writer }) {
                  writer.write({ type: "data-popup-voice-provider", data: { provider: "gemini" } });
                  writer.merge(result.toUIMessageStream<PopupMessage>({ onError: popupStreamError }));
                },
                onError: popupStreamError,
              }),
            });
          }

          return result.toUIMessageStreamResponse({
            originalMessages: messages as UIMessage[],
            onError: (error) => {
              console.error("[chat-home] AI stream unavailable");
              return popupStreamError(error);
            },
          });
        }),
    },
  },
});
