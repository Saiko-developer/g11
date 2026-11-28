type Phrase = { en: string; my: string };
type Sentence = readonly Phrase[];

// Unit number → textbook paragraph number → sentences in reading order.
export const readingPhraseTranslations = {
  1: {
    1: [
      [
        { en: "‘Manner’ refers to", my: "လုပ်ဆောင်ပုံဆိုသည်မှာ" },
        { en: "the way of doing something.", my: "တစ်စုံတစ်ရာကို လုပ်ကိုင်ပုံ ဖြစ်သည်။" },
      ],
      [
        { en: "‘Manners’ refers to", my: "အမူအကျင့်ဆိုသည်မှာ" },
        {
          en: "the way a person behaves in society.",
          my: "လူ့အသိုင်းအဝိုင်းတွင် လူတစ်ဦး ပြုမူနေထိုင်ပုံ ဖြစ်သည်။",
        },
      ],
      [
        { en: "Thus,", my: "ဒါကြောင့်" },
        {
          en: "manners can be good or bad,",
          my: "အမူအကျင့်များသည် ကောင်းနိုင်သလို ဆိုးနိုင်သည်။",
        },
        {
          en: "polite or impolite.",
          my: "ယဉ်ကျေးနိုင်သလို မယဉ်ကျေးတာလည်း ဖြစ်နိုင်သည်။",
        },
      ],
      [
        {
          en: "For example, in our Myanmar culture and society,",
          my: "ဥပမာ၊ ကျွန်ုပ်တို့၏ မြန်မာ့ယဉ်ကျေးမှုနှင့် လူမှုအသိုင်းအဝိုင်းတွင်",
        },
        { en: "at mealtimes,", my: "ထမင်းစားချိန်၌" },
        { en: "it is bad manners", my: "မယဉ်ကျေးသော အပြုအမူဖြစ်သည်။" },
        {
          en: "for a junior to start eating before a senior does.",
          my: "အသက်ငယ်သူက အသက်ကြီးသူထက် အရင် စားခြင်းသည်",
        },
      ],
      [
        { en: "It is always polite", my: "အမြဲ ယဉ်ကျေးရာရောက်သည်။" },
        {
          en: "for a junior to listen with arms folded",
          my: "ငယ်သူက လက်ပိုက်၍ နားထောင်ခြင်းသည်",
        },
        {
          en: "while he or she is spoken to by a senior",
          my: "လူကြီးတစ်ဦးက ထိုငယ်သူကို ပြောနေချိန်တွင်",
        },
        { en: "such as a parent or teacher.", my: "မိဘ သို့မဟုတ် ဆရာ၊ ဆရာမကဲ့သို့" },
      ],
      [
        {
          en: "One important point to bear in mind is that",
          my: "သတိထားရမည့် အရေးကြီးသည့် အချက်တစ်ခုမှာ",
        },
        {
          en: "every society and culture",
          my: "လူ့အသိုင်းအဝိုင်းနှင့် ယဉ်ကျေးမှုတိုင်းတွင်",
        },
        {
          en: "has its list of good and bad manners.",
          my: "ကောင်းသည်၊ ဆိုးသည်ဟု ကိုယ်ပိုင် သတ်မှတ်ထားသည့် အမူအကျင့်များ ရှိသည်။",
        },
      ],
      [
        { en: "Generally speaking,", my: "ယေဘုယျအားဖြင့်" },
        {
          en: "some manners are universal",
          my: "အချို့အမူအကျင့်များသည် နေရာတိုင်းနှင့် သက်ဆိုင်သည်။",
        },
        {
          en: "while some are culture-specific.",
          my: "အချို့မှာ ယဉ်ကျေးမှုတစ်ခုအတွက်သာ သီးခြားဖြစ်သည်။",
        },
      ],
      [
        { en: "This means that", my: "ဆိုလိုသည်မှာ" },
        {
          en: "a manner which is acceptable in one society",
          my: "လူ့အသိုင်းအဝိုင်းတစ်ခုက လက်ခံသော အမူအကျင့်တစ်ခုကို",
        },
        {
          en: "may not be tolerated in another.",
          my: "အခြားလူ့အသိုင်းအဝိုင်းတစ်ခုက လက်ခံချင်မှ လက်ခံမည်။",
        },
      ],
      [
        { en: "For instance,", my: "သာဓကတစ်ခုအနေနှင့်" },
        {
          en: "belching or breaking wind in company",
          my: "လူအများရှေ့တွင် လေချဉ်တက်ခြင်း သို့မဟုတ် လေလည်ခြင်းကို",
        },
        {
          en: "may be quite acceptable in one society",
          my: "လူ့အသိုင်းအဝိုင်းတစ်ခုတွင် ပြဿနာမရှိဟု သဘောထားနိုင်သော်လည်း",
        },
        {
          en: "but not tolerated in another.",
          my: "အခြားလူ့အသိုင်းအဝိုင်းတစ်ခုတွင် လက်မခံနိုင်ပါ။",
        },
      ],
    ],
  },
} as const satisfies Record<number, Record<number, readonly Sentence[]>>;
