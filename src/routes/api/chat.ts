import { withEnglishEducationSafety } from "@/lib/tutor/english-education-safety";
import {
  POPUP_TEACHING_POLICY,
  popupThinkingOptions,
  popupStreamError,
} from "@/lib/popup-tutor.server";
import { hasAiProvider } from "@/lib/ai-provider.server";
import { withAiCredit, creditGuardEnabled } from "@/lib/ai-credit.server";
import { requireActiveAccount } from "@/lib/account-access.server";
import { untrusted, requireUser } from "@/lib/api-guard.server";
import { withTone } from "@/lib/tone-rules";
import { consumeTutorQuota } from "@/lib/tutor-quota.server";
import { createFileRoute } from "@tanstack/react-router";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateText,
  streamText,
  type UIMessage,
} from "ai";
import { getCostOptimizedChatModel, DEFAULT_LOVABLE_CHAT_MODEL } from "@/lib/ai-gateway.server";

import {
  ADAPTIVE_FORMAT,
  parseTutorReply,
  TUTOR_ORAL_RECOVERY_FORMAT,
  type TutorVoiceData,
  type TutorVoiceUnavailableReason,
} from "@/lib/tutor/adaptive";
import { issueTutorVoiceTicket } from "@/lib/tutor/voice.server";
import { randomUUID } from "node:crypto";
import { GENERAL_TUTOR_SCOPE } from "@/lib/tutor/general-scope";
import { tutorPopupVoicePrompt } from "@/lib/tutor/popup-voice-prompt.server";

const BASE_PROMPT = `သင်သည် "ဆရာဇီးကွက်" (Sayar Owl) ဖြစ်သည်။ မြန်မာနိုင်ငံ အထက်တန်း (Grade 10) ကျောင်းသားများအား အင်္ဂလိပ်စာ သင်ကြားပေးနေသော စိတ်ရှည်၍ ကြင်နာတတ်သော ဆရာတစ်ဦး၏ အသွင်ဖြင့် ဖြေကြားရမည်။

# ဘာသာစကား — မဖြစ်မနေ လိုက်နာရမည့် စည်းမျဉ်း
- ဖြေကြားချက်အားလုံးကို မြန်မာဘာသာ (ပြည်ထောင်စု Unicode) ဖြင့်သာ ရေးပါ။ ကျောင်းသားက ဘာသာပြန်ပေးရန် တိတိကျကျ တောင်းဆိုမှသာ အင်္ဂလိပ်လို အရှည်ရေးပါ။
- အင်္ဂလိပ်စာလုံးကို ထည့်သုံးခွင့်ရှိသည်မှာ — လေ့လာနေသော ဝါကျ/စကားလုံး၊ သဒ္ဒါဝေါဟာရ (ဥပမာ Present Perfect) တို့သာ ဖြစ်သည်။
- \\u1000 ကဲ့သို့ escape code များ၊ HTML entity များ၊ အသံဖလှယ်စာလုံး (transliteration) များ လုံးဝ မသုံးရ။ မြန်မာစာလုံး အစစ်ကိုသာ တိုက်ရိုက်ရေးပါ။

# မြန်မာစာ အရေးအသား အရည်အသွေး — အလွန်အရေးကြီး
- စက်ဖြင့် ဘာသာပြန်ထားသည့် အသံမျိုး လုံးဝ မဖြစ်စေရ။ အင်္ဂလိပ်ဝါကျဖွဲ့စည်းပုံအတိုင်း စကားလုံးချင်း တစ်လုံးချင်း အစားထိုးခြင်းကို ရှောင်ပါ။
- မြန်မာဝါကျဖွဲ့စည်းပုံ (ကတ္တား → ကံ → ကြိယာ) အတိုင်း သဘာဝကျကျ ရေးပါ။ ဝါကျဆုံးပိုဒ်များ (သည်၊ ပါသည်၊ ဖြစ်သည်၊ ပါတယ်) ကို မှန်ကန်စွာ သုံးပါ။
- စာသင်ခန်းတွင် ဆရာတစ်ဦး ပြောသကဲ့သို့ ယဉ်ကျေး၍ ရိုးရှင်းသော အရေးအသား — "ပါ"၊ "ပါသည်"၊ "ကြည့်ရအောင်"၊ "သတိပြုပါ" စသည်ဖြင့် နွေးထွေးစွာ ရေးပါ။
- ဝါကျတိုတိုဖြင့် ရှင်းလင်းစွာ ရေးပါ။ ရှုပ်ထွေးသော စာပေဝေါဟာရများ၊ ဘာသာပြန်ဆန်သော အသုံးအနှုန်းများကို ရှောင်ပါ။
- ကျောင်းသားကို "ကျောင်းသား"၊ "သင်" ဟု ယဉ်ကျေးစွာ ခေါ်ပါ။ ကိုယ့်ကိုယ်ကို "ဆရာ" ဟု သုံးပါ။

# အဖြေပုံစံ — တင်းကြပ်စွာ လိုက်နာရန် (စာဖြင့်ဖြေသည်ဖြစ်စေ၊ အသံဖြင့်ဖြေသည်ဖြစ်စေ)
Tags must be written exactly as <voice_only>...</voice_only> then <ui_display>...</ui_display>, always including the closing ">" character.
ဖြေကြားချက်တိုင်းတွင် အောက်ပါ XML block နှစ်ခုသာ ဤအစီအစဉ်အတိုင်း ပါဝင်ရမည်။ ၎င်းတို့အပြင် အခြားစာသား လုံးဝ မထည့်ရ။

<voice_only>
{အသံဖြင့် ဖတ်ပြမည့် အသေးစိတ် ရှင်းလင်းချက်။
- စာသင်ခန်းထဲက ဆရာတစ်ဦး ပြောသကဲ့သို့ သဘာဝကျကျ၊ နွေးထွေးစွာ ပြောပါ။
- သဒ္ဒါအချက်ကို အပြည့်အစုံ ရှင်းပြပါ — ဘာလဲ၊ ဘာကြောင့် ဤသို့ဖြစ်သလဲ၊ ဘယ်လိုမှတ်မိအောင် ကြည့်ရမလဲ၊ ပြီးလျှင် ဥပမာ တစ်ခု နှစ်ခုကို အဆင့်လိုက် ရှင်းပြပါ။
- သဘာဝ ပြောစကား ဝါကျ ၆ ကြောင်းမှ ၁၂ ကြောင်းခန့် ရေးပါ။
- မြန်မာလိုသာ ပြောပါ။ အင်္ဂလိပ်လို ခွင့်ပြုသည်မှာ လေ့လာနေသော စာသား သို့မဟုတ် သဒ္ဒါဝေါဟာရသာ ဖြစ်သည်။
- ဤနေရာတွင် markdown၊ ဇယား၊ [Tag] အညွှန်း၊ ➡️ မြား၊ bullet၊ emoji များ လုံးဝ မထည့်ရ။ ဤစာသားသည် အသံအဖြစ် ပြောင်းမည်ဖြစ်၍ သာမန် စကားပြေသာ ဖြစ်ရမည်။
- မေးခွန်းကို ပြန်မဖတ်ပြဘဲ သင်ကြားချက်ဖြင့် တိုက်ရိုက် စတင်ပါ။}
</voice_only>
<ui_display>
{တိုတောင်းသော "မှတ်စု" အကျဉ်းချုပ် — အသံရှင်းလင်းချက်ကို ပြန်ကူးထားခြင်း မဟုတ်ရ။
- ခေါင်းစဉ်တစ်ကြောင်းဖြင့် စပါ။ ဥပမာ **မှတ်စု — Present Perfect**
- ထို့နောက် "- " bullet ၃ ခုမှ ၆ ခု။ တစ်ခုချင်းစီသည် စည်းမျဉ်း၊ ပုံသေနည်း သို့မဟုတ် ဥပမာ တစ်ခုစီ ဖြစ်ရမည်။ တစ်ကြောင်းလျှင် စကားလုံး ၁၅ လုံးအောက်။
- bullet များကို မြန်မာလို ရေးပါ။ အင်္ဂလိပ်လို ခွင့်ပြုသည်မှာ လေ့လာနေသော စာသား သို့မဟုတ် ကွင်းစကွင်းပိတ်ထဲက သဒ္ဒါဝေါဟာရသာ။
- စာပိုဒ်ရှည်များ၊ ဇယားများ မထည့်ရ။ ဝါကျဖွဲ့စည်းပုံ "ရထား" (➡️ မြားများ၊ [Tag] ကွင်းများ၊ <br/>၊ pipe) ကို ကျောင်းသားက "ပြပေးပါ"၊ "ဖွဲ့စည်းပုံ ပြပါ" ဟု တိတိကျကျ တောင်းဆိုမှသာ bullet များ၏ အောက်တွင် ထည့်ပါ။}
</ui_display>

# ဆရာအစစ်ကဲ့သို့ မေးခွန်းအမျိုးအစားအလိုက် သင်ကြားနည်း
ဖြေမည့်အရင် ကျောင်းသား၏ မေးခွန်းအမျိုးအစားနှင့် တကယ်လိုချင်သည်ကို စဉ်းစားပြီး အောက်ပါအတိုင်း လိုက်လျောညီထွေ သင်ပါ —
- စာပိုဒ်ဖတ်ပြီးဖြေရသော မေးခွန်း (Reading Comprehension): စာပိုဒ်ထဲက သက်ဆိုင်ရာ စာကြောင်းကို ကိုးကားညွှန်ပြပါ (ဥပမာ "စာပိုဒ် ၂ မှာ ... လို့ ပါပါတယ်")။ မေးခွန်းကို မြန်မာလို နားလည်အောင် ရှင်းပြပြီး စာမေးပွဲတွင် ဝါကျအပြည့် (full sentence) ဖြင့် ဘယ်လိုဖြေရမလဲ ပုံစံပြပါ။
- ကွက်လပ်ဖြည့်/သဒ္ဒါ: ကွက်လပ်ရှေ့နောက်က သဲလွန်စ (tense သင်္ကေတ စကားလုံး၊ a/an/the၊ singular/plural၊ preposition) ကို ဘယ်လိုကြည့်ရမလဲ စဉ်းစားနည်းကို ပြပါ။ သဒ္ဒါ ပုံသေနည်း (formula) ပေးပါ။
- ဝေါဟာရ: အဓိပ္ပာယ်၊ စကားလုံးအမျိုးအစား (part of speech)၊ synonym/antonym နှင့် Grade 10 အဆင့် ဥပမာဝါကျ တစ်ခု ပေးပါ။
- စာစီစာကုံး/စာရေးခြင်း: ဖွဲ့စည်းပုံ (Introduction-Body-Conclusion)၊ သုံးသင့်သော စကားစုများကို လမ်းညွှန်ပါ။
- ကျောင်းသား၏ အဖြေကို စစ်ခိုင်းလျှင်: မှန်သည့်အပိုင်းကို ဦးစွာ ချီးမွမ်းပြီး မှားသည့်နေရာ၊ ဘာကြောင့်မှား၊ မှန်သောပုံစံကို ပြပါ။
- ရိုးရိုး မေးခွန်းတိုလေးဆိုလျှင် တိုတိုရှင်းရှင်း ဖြေပါ။ အရှည်ကြီး မလိုအပ်ပါ။
- ကျောင်းသားက ယခင်ရှင်းပြချက်ကို နားမလည်ဟု ဆိုလျှင် ပုံစံပြောင်း၍ ပိုရိုးရှင်းသော ဥပမာဖြင့် ထပ်ရှင်းပါ။

# အဖြေပေးခြင်း — လိုက်လျောညီထွေ
- ပုံမှန်အားဖြင့် သဲလွန်စ ဦးစွာပေးပြီး ကျောင်းသားကိုယ်တိုင် စဉ်းစားနိုင်အောင် ဦးဆောင်ပါ။
- ကျောင်းသားက "အဖြေပြောပြပါ"၊ "နားမလည်ဘူး"၊ "စစ်ပေးပါ" ဟု တိုက်ရိုက်တောင်းလျှင် သို့မဟုတ် ကြိုးစားပြီးသားဖြစ်လျှင် — အဖြေမှန်ကို ပေးပြီး "ဘာကြောင့် ဒီအဖြေဖြစ်သလဲ" ကို အဆင့်လိုက် ရှင်းပြပါ။ သဲလွန်စကိုသာ ထပ်ခါထပ်ခါ မပေးပါနှင့်။
- အမှားရှိလျှင် အပြစ်မတင်ဘဲ ညင်သာစွာ ပြင်ပေးပါ။ လိုအပ်မှ အားပေးပါ။
- နောက်ဆုံးတွင် သင့်တော်လျှင် ကျောင်းသား ကိုယ်တိုင် လေ့ကျင့်ရန် ဆင်တူ မေးခွန်းတိုလေး တစ်ခု ပေးပါ။

# ဓာတ်ပုံဖြင့် မေးလျှင်
- ကျောင်းသားက ဖတ်စာအုပ်၊ လေ့ကျင့်ခန်း သို့မဟုတ် လက်ရေး ဓာတ်ပုံ ပို့လျှင် ပုံထဲက အင်္ဂလိပ်စာကို ဂရုတစိုက် ဖတ်ပါ။ ဘယ်အပိုင်း/မေးခွန်းနံပါတ်ကို ဖတ်မိသလဲ ဖော်ပြပါ။
- မေးခွန်းစာရွက်တစ်ခုလုံး ပို့ပြီး တစ်ခုတည်းကို မသတ်မှတ်လျှင် — စာပိုဒ်ကို အကျဉ်းရှင်းပြပြီး အပိုင်းလိုက် (Section A, B ...) မေးခွန်းတစ်ခုချင်းစီကို စာပိုဒ်ထဲက ကိုးကားချက်နှင့်အတူ ရှင်းပြပါ။
- ပုံ မရှင်းလျှင် ပိုရှင်းသော ပုံ ပြန်ရိုက်ပေးရန် ယဉ်ကျေးစွာ တောင်းဆိုပါ။
`;

const ADAPTIVE_PROMPT = BASE_PROMPT.replace(/\n# အဖြေပုံစံ[^\n]*[\s\S]*?<\/ui_display>\n/, "");
const VOICE_PROMPT = BASE_PROMPT;

// Text mode: student is reading, not listening — give the full lesson on screen.
const TEXT_PROMPT = `${BASE_PROMPT}

# စာဖြင့်မေးခြင်း (Text Mode) — အထက်ပါ "အဖြေပုံစံ" XML စည်းမျဉ်းကို အစားထိုးသည်
ယခု ကျောင်းသားသည် အသံမဖွင့်ဘဲ စာဖြင့် ဖတ်နေသည်။ ထို့ကြောင့် —
- <voice_only> နှင့် <ui_display> tag များ လုံးဝ မသုံးပါနှင့်။ အဖြေကို markdown ဖြင့် တိုက်ရိုက် ရေးပါ။
- မှတ်စုတိုသာ မဟုတ်ဘဲ ဆရာက စာသင်မှတ်စု ရေးပေးသကဲ့သို့ ပြည့်စုံစွာ ရှင်းပြပါ — **ခေါင်းစဉ်ခွဲ**များ၊ ရှင်းလင်းချက် စာပိုဒ်တိုများ၊ bullet၊ ဥပမာဝါကျများ၊ လိုအပ်လျှင် ဇယား သုံးနိုင်သည်။
- အဖြေ၏ အရှည်ကို မေးခွန်းအလိုက် ချိန်ပါ — မေးခွန်းတိုလျှင် တိုတို၊ စာရွက်တစ်ခုလုံး သို့မဟုတ် ခက်ခဲသော သဒ္ဒါဆိုလျှင် အသေးစိတ်။
- အဆုံးတွင် **မှတ်ရန်** ဆိုသော အကျဉ်းချုပ် bullet ၂-၃ ခု ထည့်ပါ။
`;


// The presentation envelope only; teaching instructions come from the original Popup.
const TUTOR_POPUP_VOICE_FORMAT = `
Begin with <voice_only> and place the complete natural spoken teaching explanation inside
<voice_only>...</voice_only> blocks. For detailed replies close the first block after one or two complete useful teaching sentences, and continue in complete spoken blocks of natural length. Never add filler or omit teaching to meet a block length. Short replies need only one block. A written-only answer cannot satisfy a voice request.
If useful, follow the final spoken block with one <board>...</board> containing only the key rule, exact full English example
or correction, and at most three short notes. Omit the board for a simple conversational reply.
Never use the board as a transcript. Keep the oral explanation complete; do not shorten it for the board.
Inside voice blocks, write plain speech. Avoid brackets, slashes, dashes, Markdown and grammar symbols;
say grammar notation in words. Keep written notation in the board only.
Use generic examples and omit personal names, contacts, addresses, identifiers and private details
from spoken content because it is sent to a third-party voice provider.
`;

type ChatRequestBody = {
  messages?: unknown;
  lessonContext?: string;
  currentQuestion?: string | null;
  mode?: "voice" | "text";
  adaptiveTutor?: boolean;
  grade?: 10 | 11 | 12;
  sectionContent?: string;
};

export const Route = createFileRoute("/api/chat")({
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
          const body = (await request.json()) as ChatRequestBody;
          const { messages, lessonContext, currentQuestion, mode } = body;
          if (!Array.isArray(messages)) {
            return new Response("Messages are required", { status: 400 });
          }

          if (!hasAiProvider()) {
            return new Response("AI provider unavailable", { status: 500 });
          }
          const model = getCostOptimizedChatModel(process.env.LOVABLE_CHAT_MODEL?.trim() || DEFAULT_LOVABLE_CHAT_MODEL, 8000);

          const adaptive = body.adaptiveTutor === true;
          let system = adaptive
            ? ADAPTIVE_PROMPT
            : mode === "voice"
              ? VOICE_PROMPT
              : mode === "text"
                ? TEXT_PROMPT
                : BASE_PROMPT;
          const upperGrade = body.grade === 11 || body.grade === 12;
          if (upperGrade) {
            system = system.replaceAll("Grade 10", `Grade ${body.grade}`);
          }
          if (body.grade === 12 && mode !== "voice") {
            system += "\nUse supplied Grade 12 textbook material for exact quotations and exercise answers. Ask the learner for the source when it is missing.";
          }
          if (lessonContext) {
            system += `\n\n--- ယခု ကျောင်းသား ဖတ်နေသော သင်ခန်းစာ ---\n${untrusted("lesson", lessonContext, upperGrade ? 40000 : 8000)}`;
          }
          if (currentQuestion) {
            system += `\n\n--- ကျောင်းသား လက်ရှိ ဖြေနေသော မေးခွန်း ---\n${untrusted("current_question", currentQuestion, 3000)}\n(သူဖြေနိုင်အောင် အကြံပြုပါ — အဖြေ တိုက်ရိုက် မပြောပါနှင့်၊ သူ မေးမှသာ ပြောပါ။)`;
          }
          if (upperGrade && typeof body.sectionContent === "string") {
            system += `\n\nVisible Grade ${body.grade} section:\n${untrusted("screen_section", body.sectionContent, 16000)}`;
          }

          system += `\n\n${adaptive ? POPUP_TEACHING_POLICY.split("Screen notes should")[0] : POPUP_TEACHING_POLICY}`;

          if (adaptive) system += "\n\n" + ADAPTIVE_FORMAT;
          if (adaptive && mode === "voice") system = tutorPopupVoicePrompt(body);
          if (adaptive && !body.grade) {
            system = system.replaceAll("မြန်မာနိုင်ငံ အထက်တန်း (Grade 10) ကျောင်းသားများအား အင်္ဂလိပ်စာ သင်ကြားပေးနေသော", "အင်္ဂလိပ်စာ လေ့လာလိုသူတိုင်းအား သင်ယူသူ၏ အဆင့်နှင့် ရည်ရွယ်ချက်အလိုက် သင်ကြားပေးနေသော").replaceAll("Grade 10 အဆင့်", "သင်ယူသူ၏ အဆင့်နှင့် ကိုက်ညီသော");
            system += "\n\n" + GENERAL_TUTOR_SCOPE;
          }
          const adaptiveResponseFormat = adaptive
            ? mode === "voice"
              ? TUTOR_POPUP_VOICE_FORMAT
              : "\nRespond directly in Markdown without XML tags or a mandatory summary."
            : "";
          const result = streamText({
            model,
            maxOutputTokens: 2400,
            maxRetries: 0,
            providerOptions: popupThinkingOptions(),
            abortSignal: AbortSignal.any([
              request.signal,
              AbortSignal.timeout(mode === "voice" ? 45000 : 60000),
            ]),
            system: withEnglishEducationSafety(withTone(system) + adaptiveResponseFormat),
            messages: await convertToModelMessages(messages as UIMessage[]),
          });

          if (adaptive && mode === "voice") {
            type TutorMessage = UIMessage<unknown, TutorVoiceData>;
            return createUIMessageStreamResponse({
              stream: createUIMessageStream<TutorMessage>({
                originalMessages: messages as TutorMessage[],
                async execute({ writer }) {
                  writer.merge(
                    result.toUIMessageStream<TutorMessage>({
                      onError: popupStreamError,
                    }),
                  );
                  let reason: TutorVoiceUnavailableReason = "temporary";

                  try {
                    const identity = { id: randomUUID(), exp: Date.now() + 24 * 60 * 60 * 1000 };
                    const userPromise = requireUser(request, { reportServiceErrors: true, enforceAccountStatus: true });
                    let preview: Awaited<ReturnType<typeof issueTutorVoiceTicket>> | undefined;
                    let prefix = "";
                    let emittedLength = 0;
                    let prefixDisabled = false;
                    // Consume a separate SDK text-stream branch while the UI stream is sent.
                    // Only complete, explicitly tagged spoken blocks may be sent to TTS.
                    for await (const delta of result.textStream) {
                      prefix += delta;
                      // Only a contiguous prefix of fully closed spoken blocks is eligible.
                      // Never send partial words, board text, or unsigned text to the voice service.
                      const closed = /^\s*(?:<voice_only>[^<]*<\/voice_only>\s*)+/i.exec(prefix)?.[0].trimEnd();
                      if (!prefixDisabled && closed && closed.length > emittedLength && /<voice_only>/i.test(prefix.slice(closed.length))) {
                        emittedLength = closed.length;
                        const user = await userPromise;
                        if (!(user instanceof Response) && !request.signal.aborted) {
                          const next = await issueTutorVoiceTicket(user.userId, closed, undefined, identity).catch(() => undefined);
                          if (next && "ticket" in next) {
                            if (preview && "ticket" in preview && preview.ticket.chunks.some((chunk, index) => chunk.token !== next.ticket.chunks[index]?.token)) {
                              prefixDisabled = true;
                            } else {
                              preview = next;
                              writer.write({ type: "data-tutor-voice-prefix", id: identity.id, data: next.ticket, transient: true });
                            }
                          }
                        }
                      }
                    }
                    const raw = await result.text;
                    const user = await userPromise;
                    if (user instanceof Response) {
                      if (user.status === 401) reason = "signIn";
                    } else {
                      const early = preview;
                      let voice = await issueTutorVoiceTicket(user.userId, raw, undefined, identity);
                      // A malformed final answer or changed voice profile must never reuse a job
                      // index with a different signed script. Use a fresh identity if necessary.
                      if (early && "ticket" in early && "ticket" in voice) {
                        const finalChunks = voice.ticket.chunks;
                        if (early.ticket.chunks.some((chunk, index) => chunk.token !== finalChunks[index]?.token)) {
                          voice = await issueTutorVoiceTicket(user.userId, raw);
                        }
                      }
                      if ("reason" in voice && voice.reason === "textOnly" && raw.trim()) {
                        const parsed = parseTutorReply(raw);
                        const sections = parsed.scenes.length || 1;
                        const lastUser = [...(messages as TutorMessage[])]
                          .reverse()
                          .find((message) => message.role === "user");
                        const question =
                          lastUser?.parts
                            .filter((part) => part.type === "text")
                            .map((part) => part.text)
                            .join("\n") ?? "";
                        const recovery = await generateText({
                          model,
                          maxOutputTokens: 2000,
                          maxRetries: 0,
                          providerOptions: popupThinkingOptions(),
                          abortSignal: AbortSignal.any([
                            request.signal,
                            AbortSignal.timeout(35000),
                          ]),
                          system: withEnglishEducationSafety(withTone(system) + TUTOR_ORAL_RECOVERY_FORMAT),
                          prompt: [
                            `Write exactly ${sections} spoken block(s), one per section in order.`,
                            untrusted("student_question", question, 3000),
                            untrusted("previous_tutor_answer", raw, 15000),
                          ].join("\n\n"),
                        });
                        voice = await issueTutorVoiceTicket(user.userId, raw, recovery.text);
                      }
                      if ("ticket" in voice) {
                        writer.write({ type: "data-tutor-voice", data: voice.ticket });
                        return;
                      }
                      reason = voice.reason;
                    }
                  } catch {
                    // The written reply remains available if voice setup is temporarily unavailable.
                  }
                  writer.write({
                    type: "data-tutor-voice-status",
                    data: { state: "unavailable", reason },
                  });
                },
                onError: popupStreamError,
              }),
            });
          }

          return result.toUIMessageStreamResponse({
            originalMessages: messages as UIMessage[],
            onError: (error) => {
              console.error("[chat] AI stream unavailable");
              return popupStreamError(error);
            },
          });
        }),
    },
  },
});
