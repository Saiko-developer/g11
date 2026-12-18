import type { Grade12BoardSupport } from "./grade12-board";
export const narration = "Your answerသင့်ရဲ့ အဖြေဟာ may be different from those of other people.တခြားသူတွေရဲ့ အဖြေတွေနဲ့ ကွဲပြားခြားနားနေနိုင်ပါတယ်။\nဒီဝါကျမှာ be different from something ဆိုတဲ့ Adjective Preposition Pattern ကို Modal Verb may be နဲ့ တွဲသုံးထားပြီး those of other people နေရာမှာ other people’s answers ကို ကိုယ်စားပြုတဲ့ Demonstrative Pronoun those ကို သုံးထားပါတယ်။";
export const support: Grade12BoardSupport = {
  scriptFaithful: true,
  title: "Your answer",
  currentSentence: {
    english: "Your answer may be different from those of other people.",
    burmese: "သင့်ရဲ့ အဖြေဟာ တခြားသူတွေရဲ့ အဖြေတွေနဲ့ ကွဲပြားခြားနားနေနိုင်ပါတယ်။",
  },
  notes: ["be different from something"],
  focus: [],
  formulas: [],
  progressiveStages: [
    {anchor: "Your answerသင့်ရဲ့", title: "Translation", notes: ["သင့်ရဲ့ အဖြေဟာ"], focus: ["Your answer"], formulas: []},
    {anchor: "ဒီဝါကျမှာ", title: "Pattern", notes: ["be different from something ဆိုတဲ့ Adjective Preposition Pattern ကို Modal Verb may be နဲ့ တွဲသုံးထားပြီး"], focus: ["may be different from"], formulas: []},
    {anchor: "those of other people နေရာမှာ", title: "Pronoun", notes: ["those of other people နေရာမှာ other people’s answers ကို ကိုယ်စားပြုတဲ့ Demonstrative Pronoun those ကို သုံးထားပါတယ်။"], focus: ["those of other people"], formulas: []},
  ],
};
