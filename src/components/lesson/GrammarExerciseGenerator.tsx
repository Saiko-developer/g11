import { useAuth } from "@/components/AuthGate";
import { useOnline } from "@/components/Offline";
import { useEffect, useRef, useState } from "react";
import { Languages, Loader2, Sparkles } from "lucide-react";

import { AnswerTryBox, ToggleReveal } from "@/components/lesson/ExerciseKit";
import { Button } from "@/components/ui/button";
import { normalizeState, remainingGenerations } from "@/lib/grammarGenLimit";

import { putLearning } from "@/lib/offline-learning";
import { useLearningRecords } from "@/lib/use-learning";
import { grammarItems, type GrammarItem as Item, type SavedGrammar } from "@/lib/saved-grammar";

/** "Practice 10 more" — AI items modelled on one real textbook grammar exercise. Max 2 per exercise per day. */
export function GrammarExerciseGenerator({
  title,
  instructions,
  samples,
  placeholder,
  grade,
  reference,
}: {
  title: string;
  instructions: string;
  samples: { text: string; answer?: string; choices?: readonly string[] }[];
  grade?: 12;
  reference?: string;
  placeholder?: string;
}) {
  const { session, account } = useAuth();
  const online = useOnline();
  const source = `${grade ?? "default"}:${reference ?? ""}:${title}:${instructions.slice(0, 80)}`;
  const today = normalizeState<Item>(null).date;
  const { records } = useLearningRecords<SavedGrammar>(account?.id, "grammar");
  const matching = records.filter(({ data }) => data.source === source);
  const [last, setLast] = useState<SavedGrammar | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeRequest = useRef<AbortController | null>(null);
  useEffect(() => () => activeRequest.current?.abort(), [account?.id, source]);
  const items = [...new Map([
    ...matching.flatMap(({ data }) => grammarItems(data.items)),
    ...(last?.source === source ? last.items : []),
  ].map((item) => [item.text, item])).values()];
  const count = matching.reduce((total, { data }) => total + (data.date === today ? data.count : 0), 0);
  const remaining = remainingGenerations(count);

  async function generate() {
    if (!session || !online || remaining <= 0 || activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/grammar-exercises", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        signal: controller.signal,
        body: JSON.stringify({
          title,
          instructions,
          grade,
          reference,
          samples: samples.slice(0, 8),
          avoid: items.map((i) => i.text),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Failed");
      const received = grammarItems(d.items);
      if (!received.length) throw Error("No usable exercises were returned.");
      if (controller.signal.aborted) return;
      const data = { source, title, instructions, grade, reference, date: today, count: 1, items: received };
      setLast(data);
      await putLearning(session.user.id, "grammar", crypto.randomUUID(), data, true);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Failed");
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setLoading(false);
      }
    }
  }

  return (
    <div className="mt-5 rounded-xl border border-primary/30 bg-primary/5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">
          ✨ More practice{items.length ? ` (${items.length})` : ""}
        </p>
        {remaining > 0 ? (
          <Button size="sm" className="gap-1.5" onClick={() => void generate()} disabled={loading || !online || !session}>
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {loading
              ? "Generating…"
              : `${items.length ? "Generate 10 more" : "Generate 10 exercises"} (${remaining} left today)`}
          </Button>
        ) : (
          <span className="text-xs font-medium text-muted-foreground">
            ✓ ဒီနေ့အတွက် ကန့်သတ်ချက် ပြည့်ပါပြီ — မနက်ဖြန် ပြန်ထုတ်နိုင်ပါသည်
          </span>
        )}
      </div>
      {!online && <p className="mt-2 text-xs text-muted-foreground">Saved exercises are available offline. New generation requires internet.</p>}
      {error ? <p className="mt-2 text-xs text-destructive">ထုတ်လုပ်၍ မရပါ။ ထပ်ကြိုးစားပါ။ ({error})</p> : null}
      {items.length ? (
        <ol className="mt-4 space-y-4">
          {items.map((q, i) => (
            <li key={i} className="rounded-xl border border-border bg-background p-3">
              <div className="flex gap-2">
                <span className="text-sm font-bold text-primary">{i + 1}.</span>
                <p className="text-sm font-medium leading-relaxed">{q.text}</p>
              </div>
              {q.translation ? (
                <div className="mt-2">
                  <ToggleReveal label="Translate Question" icon={Languages}>
                    {q.translation}
                  </ToggleReveal>
                </div>
              ) : null}
              <AnswerTryBox correct={q.answer} placeholder={placeholder} question={q.text} instructions={instructions} />
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
