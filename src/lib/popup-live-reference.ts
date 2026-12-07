export function detectReference(text: string) {
  const normalized = text.normalize("NFKC").replace(/[၀-၉]/g, c => String("၀၁၂၃၄၅၆၇၈၉".indexOf(c))).replace(/\b(?:number|no\.?|question)\s*/gi," ").replace(/နံပါတ်|အမှတ်/g," ");
  if (/whole|entire|all questions|အကုန်|အားလုံး|တစ်ပုဒ်လုံး|တစ်ခုလုံး/i.test(normalized)) return null;
  const matches = [...normalized.matchAll(/(?:exercise|လေ့ကျင့်ခန်း)\s*([a-z])\s*(?:ရဲ့|၏|က|ရဲ႕)?\s*[.:#၊-]?\s*(\d{1,3})(?!\d)/gi)];
  if (matches.length !== 1) return null;
  const number=Number(matches[0][2]); if(number<1)return null;
  return {scope:"question",exercise:matches[0][1].toUpperCase(),number};
}
