export const VOX_CLOUD_PROVIDER = "voxcpm2_cloud";
export const VOX_CLOUD_MODEL = "OpenBMB VoxCPM2";
export const VOX_CLOUD_LIMIT_BYTES = 5 * 1024 * 1024;
export const VOX_CLOUD_DEFAULTS = {
  instruction:
    "A warm, natural Burmese male teacher voice, around 30 years old, with a calm, friendly tone and clear pronunciation. Speak at a normal, unhurried conversational pace with brief natural pauses after each sentence. Maintain a professional yet engaging classroom teaching style.",
  speed: 1,
  pauseMs: 500,
  referenceEnabled: false,
  reference: null as string | null,
};
export const VOX_REFERENCE_ID = /^[a-f0-9]{64}$/;

export const VOX_MASTER_VERSION = "saya-owl-voice-v1";
export const VOX_MASTER_DEFAULTS = {
  ...VOX_CLOUD_DEFAULTS,
  referenceTranscript: "",
  cloningMode: "reference" as "reference" | "ultimate",
  burmesePace: 4.5,
  englishPace: 2.6,
};
export const VOX_MASTER_SAMPLES = {
  short: "ကဲ၊ ဒီနေ့ အင်္ဂလိပ်စာကို အတူတူ လေ့လာကြမယ်နော်။",
  long: "ဒီဝါကျကို အရင် ဖတ်ကြည့်ပါ။ ပြီးရင် ဘယ်သူက ဘာလုပ်တယ်ဆိုတာ ခွဲစဉ်းစားကြမယ်။ ကိုယ်နားလည်ထားတဲ့ အဓိပ္ပာယ်ကို ကိုယ့်စကားနဲ့ ပြန်ရှင်းကြည့်ပါ။ အလျင်မလိုပါဘူး။ တစ်ကြောင်းပြီးမှ နောက်တစ်ကြောင်း ဆက်ဖတ်ကြပါ။",
  english: "Read the sentence first. Then explain the main idea in your own words. Take a moment before the next example.",
  mixed: "ကဲ၊ Present Simple ကို အလေ့အကျင့်အကြောင်း ပြောတဲ့အခါ သုံးပါတယ်။ She reads every morning. ဒီဥပမာကို ကိုယ့်ဝါကျနဲ့ ပြန်စမ်းကြည့်ပါ။",
};
