import annotations from "./reading-phrase-annotations.json";

export type ReadingPhrase = {
  en: string;
  my: string;
  pronunciation?: { word: string; my: string };
};
type Sentence = readonly ReadingPhrase[];
type ReadingGroup = readonly Sentence[];

// Unit number → textbook paragraph number → groups of annotated sentences.
export const readingPhraseTranslations = {
  1: {
    1: [
      [
        [
          { en: "‘Manner’", my: "အမူအကျင့်" },
          {
            en: "refers to",
            my: "ရည်ညွှန်းသည်",
            pronunciation: { word: "refers", my: "ရီဖာ(စ်)" },
          },
          { en: "the way", my: "နည်းလမ်းကို" },
          { en: "of doing something.", my: "တစ်စုံတစ်ခုပြုလုပ်ခြင်း၏" },
        ],
        [
          { en: "‘Manners’", my: "ယဉ်ကျေးမှုအမူအကျင့်များ" },
          { en: "refers to", my: "ရည်ညွှန်းသည်" },
          { en: "the way", my: "ပုံစံ/နည်းလမ်းကို" },
          { en: "a person", my: "လူတစ်ဦး" },
          {
            en: "behaves",
            my: "ပြုမူနေထိုင်ပုံ",
            pronunciation: { word: "behaves", my: "ဘီဟေ့(ဗ်)စ်" },
          },
          {
            en: "in society.",
            my: "လူ့အဖွဲ့အစည်းအတွင်း",
            pronunciation: { word: "society", my: "ဆိုဆိုင်းယားတီး" },
          },
        ],
        [
          { en: "Thus,", my: "ထို့ကြောင့်", pronunciation: { word: "Thus", my: "သတ်(စ်)" } },
          { en: "manners", my: "အမူအကျင့်များသည်" },
          { en: "can be", my: "ဖြစ်နိုင်သည်" },
          { en: "good", my: "ကောင်းသော" },
          { en: "or", my: "သို့မဟုတ်" },
          { en: "bad,", my: "ဆိုးသော" },
          { en: "polite", my: "ယဉ်ကျေးသော", pronunciation: { word: "polite", my: "ပိုလိုက်(တ်)" } },
          { en: "or", my: "သို့မဟုတ်" },
          {
            en: "impolite.",
            my: "ရိုင်းစိုင်းသော",
            pronunciation: { word: "impolite", my: "အင်(မ်)ပိုလိုက်(တ်)" },
          },
        ],
      ],
      [
        [
          { en: "For example,", my: "ဥပမာအားဖြင့်" },
          {
            en: "in our Myanmar culture and society,",
            my: "ကျွန်ုပ်တို့၏ မြန်မာ့ယဉ်ကျေးမှုနှင့် လူ့အဖွဲ့အစည်းတွင်",
            pronunciation: { word: "culture", my: "ကာ(လ်)ချာ" },
          },
          { en: "at mealtimes,", my: "ထမင်းစားချိန်များ၌" },
          { en: "it is bad manners", my: "၎င်းသည် မကောင်းသောအမူအကျင့်ဖြစ်သည်" },
          {
            en: "for a junior",
            my: "အငယ်တစ်ဦးအတွက်",
            pronunciation: { word: "junior", my: "ဂျူနီယာ" },
          },
          { en: "to start eating", my: "စတင်စားသောက်ရန်" },
          {
            en: "before a senior does.",
            my: "လူကြီးတစ်ဦး မစားသောက်မီ",
            pronunciation: { word: "senior", my: "စီနီယာ" },
          },
        ],
        [
          { en: "It is always polite", my: "၎င်းသည် အမြဲတမ်း ယဉ်ကျေးမှုရှိသည်" },
          { en: "for a junior", my: "အငယ်တစ်ဦးအတွက်" },
          { en: "to listen", my: "နားထောင်ရန်" },
          {
            en: "with arms folded",
            my: "လက်ပိုက်လျက်",
            pronunciation: { word: "folded", my: "ဖိုး(လ်)ဒစ်" },
          },
          { en: "while he or she is spoken to", my: "သူ သို့မဟုတ် သူမ အပြောခံရစဉ်တွင်" },
          { en: "by a senior", my: "လူကြီးတစ်ဦးအားဖြင့်" },
          { en: "such as a parent or teacher.", my: "မိဘ သို့မဟုတ် ဆရာ၊ ဆရာမ ကဲ့သို့သော" },
        ],
      ],
      [
        [
          { en: "One important point", my: "အရေးကြီးသောအချက်တစ်ချက်" },
          { en: "to bear in mind", my: "စိတ်ထဲတွင်မှတ်ထားရန်" },
          { en: "is that", my: "ဖြစ်သည်မှာ" },
          { en: "every society and culture", my: "လူ့အဖွဲ့အစည်းနှင့် ယဉ်ကျေးမှုတိုင်းတွင်" },
          { en: "has its list", my: "၎င်း၏စာရင်း ရှိသည်" },
          { en: "of good and bad manners.", my: "ကောင်းသော နှင့် မကောင်းသော အမူအကျင့်များ၏" },
        ],
        [
          {
            en: "Generally speaking,",
            my: "ယေဘုယျအားဖြင့်ဆိုရသော်",
            pronunciation: { word: "Generally", my: "ဂျန်နရယ်လီ" },
          },
          { en: "some manners", my: "အချို့သော အမူအကျင့်များသည်" },
          {
            en: "are universal",
            my: "တစ်ကမ္ဘာလုံးနှင့်သက်ဆိုင်သည်",
            pronunciation: { word: "universal", my: "ယူနီဗာဆယ်(လ်)" },
          },
          { en: "while some", my: "အချို့မှာမူ" },
          {
            en: "are culture-specific.",
            my: "ယဉ်ကျေးမှုတစ်ခုချင်းစီနှင့်သာသက်ဆိုင်သည်",
            pronunciation: { word: "culture-specific", my: "ကာ(လ်)ချာ-စပက်စီဖစ်" },
          },
        ],
      ],
      [
        [
          { en: "This means that", my: "ဆိုလိုသည်မှာ" },
          { en: "a manner", my: "အမူအကျင့်တစ်ခု" },
          {
            en: "which is acceptable",
            my: "လက်ခံနိုင်ဖွယ်ရှိသော",
            pronunciation: { word: "acceptable", my: "အက်(က်)ဆက်ပတေဘယ်(လ်)" },
          },
          { en: "in one society", my: "လူ့အဖွဲ့အစည်းတစ်ခုတွင်" },
          {
            en: "may not be tolerated",
            my: "သည်းခံခွင့်ပြုချင်မှပြုမည်",
            pronunciation: { word: "tolerated", my: "တောလာရေးတစ်" },
          },
          { en: "in another.", my: "အခြားတစ်ခုတွင်" },
        ],
        [
          {
            en: "For instance,",
            my: "သာဓကအားဖြင့်",
            pronunciation: { word: "instance", my: "အင်(န်)စတန့်(စ်)" },
          },
          {
            en: "belching",
            my: "လေချဉ်တက်ခြင်း",
            pronunciation: { word: "belching", my: "ဘယ်(လ်)ချင်း" },
          },
          {
            en: "or breaking wind",
            my: "သို့မဟုတ် လေလည်ခြင်း",
            pronunciation: { word: "wind", my: "ဝင်း(ဒ်)" },
          },
          {
            en: "in company",
            my: "အများရှေ့/အဖွဲ့အတွင်း၌",
            pronunciation: { word: "company", my: "ကွန်ပနီ" },
          },
          { en: "may be quite acceptable", my: "အတော်လေး လက်ခံနိုင်ဖွယ်ရှိသည်" },
          { en: "in one society", my: "လူ့အဖွဲ့အစည်းတစ်ခုတွင်" },
          { en: "but not tolerated", my: "သို့သော် သည်းခံခွင့်မပြုပါ" },
          { en: "in another.", my: "အခြားတစ်ခုတွင်" },
        ],
      ],
    ],
  },
} as const satisfies Record<number, Record<number, readonly ReadingGroup[]>>;

type ParagraphAnnotations = Readonly<Partial<Record<number, readonly ReadingGroup[]>>>;
const additionalAnnotations: Readonly<Partial<Record<number, ParagraphAnnotations>>> = annotations;

export function getReadingPhraseTranslation(
  unit: number,
  paragraph: number,
): readonly ReadingGroup[] | undefined {
  if (unit === 1 && paragraph === 1) return readingPhraseTranslations[1][1];
  return additionalAnnotations[unit]?.[paragraph];
}
