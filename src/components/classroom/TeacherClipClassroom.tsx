import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthGate";
import { RequireSignIn } from "@/components/RequireSignIn";
import { SayaOwlAvatar } from "@/components/SayaOwlAvatar";
import { Button } from "@/components/ui/button";
import { grade12Skills, grade12Units, type Grade12Skill } from "@/data/grade12/syllabus";
import { skillLabels } from "@/lib/classroom/unit-course";

type ApprovedClip = { id: string; version: string; text: string };

export function TeacherClipClassroom({
  unit,
  skill,
  autoStart,
}: {
  unit: number;
  skill?: Grade12Skill;
  autoStart: boolean;
}) {
  const { session } = useAuth();
  const [section, setSection] = useState<Grade12Skill>(skill ?? "reading");
  return (
    <section className="space-y-5 py-6">
      <header className="flex items-center gap-4">
        <SayaOwlAvatar state="ready" size={56} />
        <div>
          <p className="text-sm text-primary">Grade 12 · Unit {unit} · Saya Owl Teaching</p>
          <h1 className="text-2xl font-bold">{grade12Units[unit - 1]?.title}</h1>
          <a
            className="text-sm text-primary underline"
            href={`/grade-12?unit=${unit}&skill=${section}`}
          >
            စာအုပ် section ကို ကိုယ်တိုင်လေ့လာမယ်
          </a>
        </div>
      </header>
      <nav aria-label="Unit teaching sections" className="flex flex-wrap gap-2">
        {grade12Skills.map((item) => (
          <Button
            key={item}
            variant={section === item ? "default" : "outline"}
            aria-pressed={section === item}
            onClick={() => setSection(item)}
          >
            {skillLabels[item]}
          </Button>
        ))}
      </nav>
      {session ? (
        <ApprovedNarration
          key={`${session.user.id}:${unit}:${section}`}
          unit={unit}
          section={section}
          autoStart={autoStart}
        />
      ) : (
        <RequireSignIn>
          <span />
        </RequireSignIn>
      )}
    </section>
  );
}

function ApprovedNarration({
  unit,
  section,
  autoStart,
}: {
  unit: number;
  section: Grade12Skill;
  autoStart: boolean;
}) {
  const url = `/api/classroom?mode=teacher-clips&grade=12&unit=${unit}&skill=${section}`;
  const [clips, setClips] = useState<ApprovedClip[] | null>(null);
  const [cursor, setCursor] = useState(0);
  const [source, setSource] = useState("");
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  const continuePlaying = useRef(autoStart);
  const current = clips?.[cursor];

  useEffect(() => {
    const controller = new AbortController();
    void fetch(url, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!Array.isArray(data.clips)) throw Error();
        if (!controller.signal.aborted) setClips(data.clips);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("သင်ခန်းစာအသံစာရင်း မရသေးပါ။ ပြန်စမ်းကြည့်ပါ။");
      });
    return () => controller.abort();
  }, [url, reload]);

  useEffect(() => {
    if (!current) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    const identity = new URLSearchParams({ clip: current.id, version: current.version });
    void fetch(`${url}&${identity}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("အသံဖွင့်မရသေးပါ။ ပြန်စမ်းကြည့်ပါ။");
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [current, url]);

  useEffect(() => {
    if (source && continuePlaying.current) void audio.current?.play().catch(() => {});
  }, [source]);

  function select(index: number, play: boolean) {
    if (index === cursor) return;
    continuePlaying.current = play;
    setSource("");
    setError("");
    setCursor(index);
  }

  if (error)
    return (
      <div className="space-y-2 rounded-xl border p-4">
        <p role="alert">{error}</p>
        <Button
          variant="outline"
          onClick={() => {
            setError("");
            setClips(null);
            setSource("");
            setCursor(0);
            setReload((previous) => previous + 1);
          }}
        >
          ပြန်စမ်းကြည့်မယ်
        </Button>
      </div>
    );
  if (!clips) return <p role="status">သင်ခန်းစာ ပြင်ဆင်နေပါတယ်…</p>;
  if (!current)
    return (
      <p className="rounded-xl border bg-card p-5" role="status">
        ဒီအပိုင်းအတွက် ဆရာ အတည်ပြုထားတဲ့ အသံ မရှိသေးပါ။ စာအုပ်ကို ကိုယ်တိုင် လေ့လာနိုင်ပါတယ်။
      </p>
    );

  return (
    <div className="space-y-4 rounded-2xl border bg-card p-5">
      <h2 className="text-lg font-bold">{skillLabels[section]}</h2>
      {source ? (
        <audio
          ref={audio}
          className="w-full"
          controls
          src={source}
          aria-label={`${skillLabels[section]} teaching clip ${cursor + 1}`}
          onError={() => setError("အသံဖွင့်မရသေးပါ။ ပြန်စမ်းကြည့်ပါ။")}
          onEnded={() => {
            if (cursor + 1 < clips.length) select(cursor + 1, true);
          }}
        />
      ) : (
        <p role="status">အသံ ပြင်ဆင်နေပါတယ်…</p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" disabled={cursor === 0} onClick={() => select(cursor - 1, false)}>
          Previous clip
        </Button>
        <span className="text-sm text-muted-foreground">
          {cursor + 1} / {clips.length}
        </span>
        <Button
          variant="outline"
          disabled={cursor + 1 === clips.length}
          onClick={() => select(cursor + 1, false)}
        >
          Next clip
        </Button>
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-medium">ဆရာပြောစာသား ဖတ်မယ်</summary>
        <p className="mt-3 whitespace-pre-wrap leading-loose">{current.text}</p>
      </details>
    </div>
  );
}
