import { Link } from "@tanstack/react-router";
import { Play } from "lucide-react";
import { SayaOwlAvatar } from "@/components/SayaOwlAvatar";

/** Unit entry keeps the existing self-study material beside teacher-led learning. */
export function StartClassCard({
  grade = 10,
  unit = 1,
  compact = false,
}: {
  grade?: 10 | 11 | 12;
  unit?: number;
  compact?: boolean;
}) {
  const ready = (grade === 10 && unit === 1) || (grade === 12 && unit >= 1 && unit <= 12);
  return (
    <section
      aria-label={`Grade ${grade} Unit ${unit} learning modes`}
      className={compact ? "pt-1 sm:px-2 sm:pt-2" : "mx-auto max-w-6xl pt-2 sm:px-4 sm:pt-6"}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-primary p-2.5 text-primary-foreground sm:flex-nowrap sm:gap-4 sm:rounded-2xl sm:p-5">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:items-start sm:gap-3">
          <span className="hidden shrink-0 sm:block"><SayaOwlAvatar state="ready" size={48} /></span>
          <div>
            <p className="hidden text-xs opacity-80 sm:block">
              Grade {grade} · Unit {unit}
            </p>
            <h2 className="text-sm font-bold sm:mt-1 sm:text-lg">Saya Owl နဲ့ သင်မလား၊ ကိုယ်တိုင် လေ့လာမလား?</h2>
            <p className="hidden text-sm leading-loose opacity-90 sm:mt-2 sm:block">
              {grade === 12 && unit > 1
                ? "ဆရာ အတည်ပြုထားတဲ့ ရှင်းလင်းချက်တွေကို နားထောင်ပြီး သင်ယူနိုင်ပါတယ်။"
                : ready
                  ? "Section တစ်ခုပြီးတစ်ခု ဆရာသင်ပေးမယ်။ ရပ်ထားတဲ့နေရာက ပြန်ဆက်နိုင်ပါတယ်။"
                  : "Self-study ကို ဖွင့်လေ့လာနိုင်ပါတယ်။ Saya Owl Teaching ကို စစ်ဆေးပြင်ဆင်နေဆဲပါ။"}
            </p>
          </div>
        </div>
        {ready && (
          <Link
            to="/class"
            search={{ start: true, grade, unit, skill: undefined }}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-background px-3 py-2 text-xs font-bold text-foreground hover:bg-secondary sm:min-h-12 sm:rounded-xl sm:px-5 sm:py-3 sm:text-base"
          >
            <Play className="h-4 w-4" />
            {grade === 12 && unit > 1 ? "အတန်းစမယ်" : "အတန်းစမယ် / ဆက်သင်မယ်"}
          </Link>
        )}
      </div>
      {compact && (
        <p className="hidden mt-3 text-xs text-muted-foreground sm:block">
          Self-study — အောက်က section များကို ကိုယ်တိုင်ရွေး လေ့လာနိုင်ပါတယ်။
        </p>
      )}
    </section>
  );
}
