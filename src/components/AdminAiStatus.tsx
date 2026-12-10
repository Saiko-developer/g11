import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { checkAiStatus, checkSpeechFallbackStatus } from "@/lib/ai-status.functions";

type Result = Awaited<ReturnType<typeof checkAiStatus>>;

function Row({ label, c }: { label: string; c?: Result["openRouter"] }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-input px-3 py-2 text-sm sm:flex-row sm:items-start sm:justify-between">
      <span className="font-medium">{label}</span>
      {!c ? (
        <span className="text-muted-foreground">—</span>
      ) : c.ok ? (
        <span className="text-primary">✅ အလုပ်လုပ်နေပါသည် ({(c.ms / 1000).toFixed(1)}s)</span>
      ) : (
        <span
          className="min-w-0 whitespace-normal break-words text-destructive sm:max-w-[70%]"
          title={c.message}
        >
          ❌ {c.message}
        </span>
      )}
    </div>
  );
}

export function AdminAiStatus() {
  const check = useServerFn(checkAiStatus);
  const checkSpeech = useServerFn(checkSpeechFallbackStatus);
  const [speech, setSpeech] = useState<Result["openRouter"]>();
  const [speechBusy, setSpeechBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      setRes(await check());
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const runSpeech = async () => {
    setSpeechBusy(true);
    setErr(null);
    try {
      setSpeech(await checkSpeech());
    } catch (error) {
      setErr((error as Error).message);
    } finally {
      setSpeechBusy(false);
    }
  };

  return (
    <div className="mb-6 rounded-xl border border-input bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">🤖 AI ချိတ်ဆက်မှု အခြေအနေ</h2>
          <p className="text-xs text-muted-foreground">
            OpenRouter (ပထမ) နှင့် Google Gemini (အရန်) ကို စစ်ဆေးပါ
          </p>
        </div>
        <button
          onClick={run}
          disabled={busy}
          className="rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-60"
        >
          {busy ? "စစ်ဆေးနေသည်…" : "စစ်ဆေးမည်"}
        </button>
      </div>
      <div className="grid gap-2">
        <Row label="OpenRouter" c={res?.openRouter} />
        <Row label="Google Gemini Key (Text)" c={res?.gemini} />
        <Row label="Google Gemini Voice Fallback" c={speech} />
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={runSpeech}
            disabled={speechBusy}
            className="rounded-lg border border-input px-3 py-2 text-sm disabled:opacity-60"
          >
            {speechBusy ? "အသံစစ်ဆေးနေသည်…" : "Gemini အသံ fallback စမ်းမည်"}
          </button>
          <p className="text-xs text-muted-foreground">
            နှိပ်မှသာ အသံတိုတစ်ခုဖြင့် စမ်းမည်။ Google API usage ရှိနိုင်ပါသည်။
          </p>
        </div>
      </div>
      {err && <p className="mt-2 text-sm text-destructive">{err}</p>}
    </div>
  );
}
