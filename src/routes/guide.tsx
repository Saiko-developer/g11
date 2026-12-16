import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { StudentDetailWorkspace, validateWorkspaceGrade, useWorkspaceGrade } from "@/components/StudentDetailWorkspace";
import { TopupPanel } from "@/components/Topup";
import { useAuth } from "@/components/AuthGate";

export const Route = createFileRoute("/guide")({
  validateSearch: validateWorkspaceGrade,
  head: () => ({
    meta: [
      { title: "လမ်းညွှန် & Credits — Sayar Owl Academy" },
      { name: "description", content: "Student and teacher learning guide and available credit options." },
      { property: "og:title", content: "User Guide & Credits — Sayar Owl Academy" },
      { property: "og:description", content: "How to learn, practise and manage classrooms in Sayar Owl Academy." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: GuidePage,
});

type Step = { t: string; d: string[]; link?: { to: "/classrooms" | "/progress"; label: string } };

const STUDENT_STEPS: Step[] = [
 {t:"စတင်အသုံးပြုရန်",d:["Google အကောင့်ဖြင့် Sign in ဝင်ပါ။ ဘယ်ဘက် Sidebar ရှိ Grade ရွေးချယ်သည့်ခလုတ်မှ Grade 10၊ 11 သို့မဟုတ် 12 ကို ရွေးပါ။","Learning profile တွင် မိမိလေ့လာလိုသည့် အပိုင်းများနှင့် လက်ရှိအခြေအနေကို သတ်မှတ်နိုင်ပါသည်။"]},
 {t:"Today — နေ့စဉ်လေ့လာရန်",d:["လက်ရှိ Unit နှင့် သင်ယူရမည့် အပိုင်းကို ကြည့်ပြီး တစ်ဆင့်ချင်း လေ့လာပါ။ တစ်ရက်အတွင်း မပြီးပါက နောက်နေ့တွင် ဆက်လေ့လာနိုင်ပါသည်။","Grade 12 တွင် သင်ယူမှုနှင့် စာမေးပွဲပုံစံ လေ့ကျင့်မှုများကို ဆက်စပ်ပေးထားပါသည်။"]},
 {t:"Learn — သင်ခန်းစာလေ့လာရန်",d:["By Unit မှ Unit အလိုက်၊ By Section မှ Reading၊ Grammar၊ Vocabulary၊ Listening၊ Speaking နှင့် Writing အလိုက် ရွေးချယ်ပါ။","ရရှိနိုင်သည့် Saya Owl သင်ကြားချက်၊ အသံဖိုင်နှင့် Whiteboard ရှင်းလင်းချက်များကို နားထောင်လေ့လာပါ။"]},
 {t:"Practice — လေ့ကျင့်ရန်",d:["By Unit ဖြင့် သင်ယူထားသော Unit ကို လေ့ကျင့်ပါ။ Mixed Units ဖြင့် Unit များကို ပေါင်းစပ်လေ့ကျင့်နိုင်ပါသည်။","မေးခွန်းများကို ကိုယ်တိုင်ဖြေကြည့်ပြီး Check answer ဖြင့် စစ်ဆေးပါ။ မသိသေးသည့်အချက်များကို Saya Owl ထံမှ အကူအညီတောင်းပါ။"]},
 {t:"Exams — စာမေးပွဲပြင်ဆင်ရန်",d:["AI Mock Exam ဖြင့် စာမေးပွဲအပြည့် သို့မဟုတ် သတ်မှတ်ထားသည့် Section များကို ရွေးချယ်နိုင်ပါသည်။","Grade 12 တွင် ထုတ်ပြန်ထားသော Past Questions၊ My Papers & Practice Sets နှင့် Mistake Notebook တို့ကို အသုံးပြုနိုင်ပါသည်။","Letter နှင့် Essay တွင် မေးခွန်းညွှန်ကြားချက်အတိုင်း ရွေးချယ်ဖြေဆိုပါ။ Exam Results တွင် ရရှိထားသော ရလဒ်များကို ပြန်ကြည့်ပါ။"]},
 {t:"AI Tutor နှင့် Upload exam paper",d:["AI Tutor သို့မဟုတ် Popup Saya Owl ဖြင့် သင်ခန်းစာအကြောင်း စာရိုက်၍ဖြစ်စေ၊ ရရှိနိုင်သည့် အသံစနစ်ဖြင့်ဖြစ်စေ မေးမြန်းပါ။","Upload exam paper မှ စာမေးပွဲစာရွက်တင်၍ ရရှိနိုင်သည့် ရှင်းလင်းချက်နှင့် စစ်ဆေးမှုကို အသုံးပြုပါ။"]},
 {t:"Roadmap — သင်ယူရမည့်လမ်းကြောင်း",d:["Unit များနှင့် သင်ယူရမည့် Section များကို ကြည့်နိုင်ပါသည်။ Grade 12 တွင် Unit knowledge checkpoint ရရှိနိုင်ပါသည်။"]},
 {t:"My Progress — တိုးတက်မှုကြည့်ရန်",d:["Grade ရွေးပြီး ပြီးစီးသော သင်ခန်းစာများ၊ Unit များ၊ ဖြေဆိုထားသည့် လေ့ကျင့်ခန်းနှင့် ကိုက်ညီသော အဖြေများကို Overview တွင် ကြည့်ပါ။","History တွင် အကောင့်တစ်ခုလုံး၏ မှတ်တမ်းများ၊ Saved resources တွင် သိမ်းထားသော စာရွက်များနှင့် Grammar lessons များကို ပြန်ဖွင့်ပါ။"],link:{to:"/progress",label:"My Progress ဖွင့်ရန်"}},
 {t:"Classrooms — ဆရာနှင့်အတူ သင်ယူရန်",d:["ဆရာပေးသော Class Code နှင့် အမည်ကို ထည့်ပြီး အတန်းဝင်ပါ။ Assignments၊ Class Feed နှင့် Chat ကို အသုံးပြုနိုင်ပါသည်။"],link:{to:"/classrooms",label:"Classrooms ဖွင့်ရန်"}}
];
const TEACHER_STEPS: Step[]=[
 {t:"Teacher Role လျှောက်ထားရန်",d:["My Progress ရှိ Classrooms အပိုင်းမှ Teacher Role တောင်းခံနိုင်ပါသည်။"],link:{to:"/progress",label:"My Progress ဖွင့်ရန်"}},
 {t:"အတန်းဖွင့်ရန်",d:["Classrooms တွင် Create Class ကို နှိပ်၍ အတန်းဖွင့်ပါ။ Class Code ကို ကျောင်းသားများထံ ပေးပါ။"],link:{to:"/classrooms",label:"Classrooms ဖွင့်ရန်"}},
 {t:"သင်ခန်းစာနှင့် စာမေးပွဲပေးရန်",d:["Assignments မှ အတန်းအတွက် လေ့ကျင့်ခန်းနှင့် စာမေးပွဲများ စီစဉ်ပါ။ ရရှိနိုင်သည့် AI စာမေးပွဲထုတ်စနစ်ကို အသုံးပြုနိုင်ပါသည်။"]},
 {t:"အဖြေလွှာ စစ်ဆေးရန်",d:["AI အမှတ်ခြစ်စနစ်မှ အကြမ်းရလဒ်ကို စစ်ဆေးပြီး လိုအပ်သလို အမှတ်နှင့် Feedback ပြင်ပါ။ အတည်ပြုပြီးမှ ကျောင်းသားထံ ပေးပို့ပါ။"]},
 {t:"Class Feed၊ Chat နှင့် Gradebook",d:["အတန်းကြေညာချက်များ ပေးပို့ပါ။ ကျောင်းသားများနှင့် သီးသန့်ဆက်သွယ်နိုင်ပြီး Students & Grades မှ ရလဒ်များ ကြည့်နိုင်ပါသည်။"]}
];
const STUDENT_BENEFITS=["မိမိအရှိန်ဖြင့် နေ့စဉ်လေ့လာနိုင်ခြင်း","သင်ခန်းစာနှင့် လေ့ကျင့်ခန်းများ ဆက်စပ်လေ့လာနိုင်ခြင်း","သိမ်းထားသော တိုးတက်မှုမှတ်တမ်း ပြန်ကြည့်နိုင်ခြင်း","မြန်မာလို ရှင်းလင်းချက်ရယူနိုင်ခြင်း"];
const TEACHER_BENEFITS=["သင်ခန်းစာနှင့် စာမေးပွဲ စီစဉ်နိုင်ခြင်း","AI အကြမ်းအမှတ်ကို ဆရာကိုယ်တိုင် ပြန်စစ်နိုင်ခြင်း","ကျောင်းသားနှင့် ဆက်သွယ်နိုင်ခြင်း","အတန်းရလဒ် စုစည်းကြည့်နိုင်ခြင်း"];
const STUDENT_FAQ:[string,string][]=[
 ["အကောင့်ဝင်ပြီး ပြန်လေ့လာရင် မှတ်တမ်းတွေ ရှိနေမလား?","အကောင့်နှင့် ချိတ်ဆက်ထားသော မှတ်တမ်းများကို Sync ပြီးနောက် ပြန်ကြည့်နိုင်ပါသည်။ အင်တာနက်ပြတ်တောက်နေပါက သိမ်းဆည်းမှု အခြေအနေကို စစ်ဆေးပါ။"],
 ["စာမေးပွဲအမှတ် ဘယ်မှာ ကြည့်ရမလဲ?","Exams ရှိ Exam Results သို့မဟုတ် My Progress ရှိ History တွင် ကြည့်နိုင်ပါသည်။ Classroom စာမေးပွဲများတွင် ဆရာအတည်ပြုချက် လိုအပ်နိုင်ပါသည်။"],
 ["AI မေးခွင့် ကုန်သွားရင်?","လက်ရှိအကောင့်တွင် ပြထားသော အသုံးပြုခွင့်နှင့် Credit အခြေအနေကို စစ်ဆေးပါ။"],
 ["အသံ မထွက်ရင်?","အသံအတိုးအကျယ်၊ Browser အသံနှင့် Microphone ခွင့်ပြုချက်၊ အင်တာနက်ချိတ်ဆက်မှုတို့ကို စစ်ဆေးပါ။"],
 ["အကူအညီ ဘယ်လိုတောင်းရမလဲ?","Profile ရှိ Help & Feedback မှ Admin ထံ ဆက်သွယ်နိုင်ပါသည်။"]
];
const TEACHER_FAQ:[string,string][]=[
 ["AI အမှတ် ပြင်နိုင်ပါသလား?","အတည်မပြုမီ AI အကြမ်းအမှတ်ကို ပြန်စစ်ပြီး လိုအပ်သလို ပြင်ပါ။"],
 ["Teacher Role ဘယ်လိုရနိုင်ပါသလဲ?","My Progress ရှိ Classrooms အပိုင်း သို့မဟုတ် Help & Feedback မှ တောင်းခံပါ။"]
];
const CREDIT_FAQ:[string,string][]=[
 ["Credit ဝယ်ယူမှု ဘယ်လိုအတည်ပြုသလဲ?","ငွေလွှဲ Transaction နံပါတ် တင်ပြီး Admin အတည်ပြုချက် ရရှိသောအခါ လက်ရှိ Credit ကို စစ်ဆေးပါ။"],
 ["အခမဲ့ အသုံးပြုခွင့် ဘယ်လောက်ရှိသလဲ?","အသုံးပြုခွင့်နှင့် ဝန်ဆောင်မှုအခြေအနေ ပြောင်းလဲနိုင်သောကြောင့် App ထဲတွင် လက်ရှိပြထားသော ကန့်သတ်ချက်ကို ကြည့်ပါ။"]
];

const CREDIT_STEPS: Step[] = [
  { t: "Package ရွေးပါ", d: ["AI Tutor Credit (မေးခွန်း) သို့မဟုတ် Exam Credit (စာမေးပွဲထုတ်) ကို ရွေးပါ။"] },
  { t: "ငွေလွှဲပါ", d: ["ပြထားသော KPay အကောင့်သို့ Package ဈေးနှုန်းအတိုင်း လွှဲပါ။"] },
  { t: "Txn နံပါတ် တင်ပါ", d: ["ငွေလွှဲ Transaction နံပါတ်ကို ဖြည့်ပြီး Submit နှိပ်ပါ။"] },
  { t: "အတည်ပြုချက် စောင့်ပါ", d: ["Admin အတည်ပြုသည်နှင့် Credit အလိုအလျောက် ထည့်ပေးပါမည်။"] },
];

const HELP_PHONE = "09666144978";

function FaqList({ title, items, card }: { title: string; items: [string, string][]; card: string }) {
  return (
    <section className={card}>
      <h2 className="mb-2 font-semibold">{title}</h2>
      <div className="space-y-2">
        {items.map(([q, a]) => (
          <details key={q} className="rounded-lg bg-muted p-3 text-sm">
            <summary className="cursor-pointer font-medium">{q}</summary>
            <p className="mt-2 text-muted-foreground">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function Bullets({ title, items, card }: { title: string; items: string[]; card: string }) {
  return (
    <section className={card}>
      <h2 className="mb-2 font-semibold">{title}</h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {items.map((x) => <li key={x} className="rounded-lg bg-muted p-3 text-sm">✅ {x}</li>)}
      </ul>
    </section>
  );
}

function HelpCard({ card }: { card: string }) {
  return (
    <section className={card}>
      <h2 className="font-semibold">🙋 အကူအညီ လိုအပ်ပါသလား?</h2>
      <p className="mt-1 text-sm text-muted-foreground">Admin ထံ တိုက်ရိုက် ဆက်သွယ်နိုင်ပါသည် — {HELP_PHONE}</p>
      <p className="mt-2 rounded-lg bg-muted p-2 text-sm">💡 အကောင့်ဝင်ထားပါက ညာဘက်အပေါ်ရှိ Profile ထဲမှ <b>💬 Help &amp; Feedback</b> ကို နှိပ်၍ Admin ထံ တိုက်ရိုက် စာပို့မေးမြန်းနိုင်ပါသည်။</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href="https://t.me/+959666144978" target="_blank" rel="noopener noreferrer" className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">✈️ Telegram ဖြင့် Chat</a>
        <a href={`tel:${HELP_PHONE}`} className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium">📞 ဖုန်းခေါ်ရန်</a>
      </div>
    </section>
  );
}

function StepGuide({ title, steps, card }: { title: string; steps: Step[]; card: string }) {
  const grade=useWorkspaceGrade();
  return (
    <section className={card}>
      <h2 className="mb-3 font-semibold">{title}</h2>
      <div className="space-y-2">
        {steps.map((s, i) => (
          <div key={s.t} className="flex gap-3 rounded-lg border border-border p-4">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</div>
            <div className="text-sm">
              <div className="font-semibold">{s.t}</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">{s.d.map((x) => <li key={x}>{x}</li>)}</ul>
              {s.link && <Link to={s.link.to} search={{grade}} className="mt-1 inline-block font-medium text-primary underline">{s.link.label} ➔</Link>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}


type Tab = "student" | "teacher" | "credits";
const TABS: [Tab, string][] = [["student", "🎓 ကျောင်းသား"], ["teacher", "👩‍🏫 ဆရာ/မ"], ["credits", "💳 Credit"]];

function GuidePage() {
  const [tab, setTab] = useState<Tab>("student");
  const { session } = useAuth();
  const card = "rounded-xl border border-border bg-card p-4 sm:p-5";
  return (
    <div className="min-h-screen bg-background text-foreground">
      <StudentDetailWorkspace tab="study" title="Guide" popup={true}><main lang="my" className="mx-auto w-full min-w-0 max-w-4xl space-y-4">
        <header><h1 className="text-2xl font-bold">အသုံးပြုနည်း လမ်းညွှန်</h1><p className="mt-1 text-sm text-muted-foreground">Grade 10၊ 11 နှင့် 12 · ကျောင်းသားနှင့် ဆရာများအတွက်</p></header>
        <div role="group" aria-label="Guide audience" className="grid grid-cols-3 gap-1 rounded-xl border bg-card p-1">
          {TABS.map(([k, l]) => (
            <button key={k} type="button" aria-pressed={tab===k} onClick={() => setTab(k)} className={`rounded-lg min-h-11 py-2 text-xs font-semibold sm:text-sm ${tab === k ? "bg-primary/10 text-primary" : "text-muted-foreground"}`}>{l}</button>
          ))}
        </div>

        {tab === "student" && (
          <>
            <StepGuide title="ကျောင်းသား အသုံးပြုပုံ" steps={STUDENT_STEPS} card={card} />
            <Bullets title="🌟 ကျောင်းသားများ ရရှိမည့် အကျိုးကျေးဇူး" items={STUDENT_BENEFITS} card={card} />
            <FaqList title="❓ ကျောင်းသား FAQs" items={STUDENT_FAQ} card={card} />
            <HelpCard card={card} />
          </>
        )}
        {tab === "teacher" && (
          <>
            <StepGuide title="ဆရာ/မ အသုံးပြုပုံ" steps={TEACHER_STEPS} card={card} />
            <Bullets title="🌟 ဆရာ/မများ ရရှိမည့် အကျိုးကျေးဇူး" items={TEACHER_BENEFITS} card={card} />
            <FaqList title="❓ ဆရာ/မ FAQs" items={TEACHER_FAQ} card={card} />
            <HelpCard card={card} />
          </>
        )}
        {tab === "credits" && (
          <>
            <StepGuide title="💳 Credit ဝယ်ယူနည်း" steps={CREDIT_STEPS} card={card} />
            <FaqList title="❓ Credit FAQs" items={CREDIT_FAQ} card={card} />
            {session ? (
              <TopupPanel showTabs />
            ) : (
              <p className={card}>Credit ဝယ်ယူရန် အကောင့်ဝင်ပါ။</p>
            )}
            <HelpCard card={card} />
          </>
        )}
      </main></StudentDetailWorkspace>
    </div>
  );
}
