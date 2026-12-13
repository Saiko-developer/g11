import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthGate";
import { useOnline } from "@/components/Offline";
import { useTextbookOfflineStatus } from "@/lib/registerSW";
import type { AccountProfile } from "@/lib/offline-learning";
import { BarChart3, CreditCard, Download, FileText, LogOut, Zap } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TopupPanel } from "@/components/Topup";
import { HelpIcon, SupportThread, useSupportUnread } from "@/components/Support";
import type { TutorQuota } from "@/components/TutorQuotaBar";

/** Circular SVG ring with an animated fill. */
function Ring({
  value,
  max,
  label,
  sub,
  icon,
  glow,
}: {
  value: number;
  max: number;
  label: string;
  sub: string;
  icon: React.ReactNode;
  glow?: boolean;
}) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setShown(pct), 80);
    return () => clearTimeout(t);
  }, [pct]);
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative h-24 w-24 transition-transform duration-300 hover:scale-105">
        {glow && (
          <div
            className="absolute inset-0 animate-[spin_4s_linear_infinite] rounded-full opacity-70 blur-[2px]"
            style={{
              background:
                "conic-gradient(from 0deg, transparent 0deg, hsl(var(--accent, 40 90% 55%)) 90deg, transparent 180deg)",
            }}
          />
        )}
        <svg viewBox="0 0 80 80" className="relative h-24 w-24 -rotate-90">
          <circle cx="40" cy="40" r={r} className="fill-card stroke-muted" strokeWidth="6" />
          <circle
            cx="40"
            cy="40"
            r={r}
            fill="none"
            strokeWidth="6"
            strokeLinecap="round"
            className={glow ? "stroke-amber-500" : "stroke-primary"}
            strokeDasharray={c}
            strokeDashoffset={c * (1 - shown)}
            style={{ transition: "stroke-dashoffset 1.1s cubic-bezier(.2,.8,.2,1)" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={glow ? "text-amber-500" : "animate-pulse text-primary"}>{icon}</span>
          <span className="text-base font-bold leading-tight">{label}</span>
        </div>
      </div>
      <span className="text-[11px] font-medium text-muted-foreground">{sub}</span>
    </div>
  );
}

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
type InstallWindow = Window & { __academyInstallPrompt?: InstallPrompt | null };
function installWindow() {
  return window as InstallWindow;
}

function InstallAppMenuItem({ onSelect }: { onSelect: () => void }) {
  const [installed, setInstalled] = useState(false);
  const [instructions, setInstructions] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(display-mode: standalone)");
    const refresh = () =>
      setInstalled(
        media.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
      );
    const complete = () => setInstalled(true);
    refresh();
    media.addEventListener("change", refresh);
    window.addEventListener("appinstalled", complete);
    return () => {
      media.removeEventListener("change", refresh);
      window.removeEventListener("appinstalled", complete);
    };
  }, []);
  async function install() {
    if (busy) return;
    if (window.self !== window.top || /(^|\.)lovableproject(-dev)?\.com$/.test(location.hostname)) {
      setInstructions(true);
      return;
    }
    const prompt = installWindow().__academyInstallPrompt;
    if (!prompt) {
      setInstructions(true);
      return;
    }
    installWindow().__academyInstallPrompt = null;
    setBusy(true);
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === "accepted") onSelect();
    } catch {
      setInstructions(true);
    } finally {
      setBusy(false);
    }
  }
  if (installed) return null;
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => void install()}
        className="flex w-full items-center gap-3 border-t border-border px-4 py-3 text-sm hover:bg-muted disabled:opacity-60"
      >
        <span className="rounded-lg bg-primary/10 p-1.5 text-primary">
          <Download className="h-4 w-4" />
        </span>
        <span className="flex-1 text-left">
          Download App
          <span className="block text-[11px] text-muted-foreground">
            အက်ပ် ထည့်သွင်းရန် / Install App
          </span>
        </span>
      </button>
      {instructions && (
        <div
          role="status"
          className="mx-3 mb-3 rounded-lg border bg-muted/40 p-3 text-xs space-y-2"
        >
          <p className="font-medium">Install Saya Owl Academy</p>
          {typeof window !== "undefined" && window.self !== window.top ? (
            <p>Open the published app in a separate browser tab to install.</p>
          ) : typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent) ? (
            <p>Safari → Share → Add to Home Screen.</p>
          ) : typeof navigator !== "undefined" &&
            /Safari/.test(navigator.userAgent) &&
            !/Chrome|Chromium|Edg/.test(navigator.userAgent) ? (
            <p>Safari → File → Add to Dock (if available).</p>
          ) : (
            <p>
              Use the install icon at the right of the browser address bar, or choose Install app in
              the browser menu.
            </p>
          )}
          <p className="text-muted-foreground">The browser controls installation availability.</p>
          <button
            type="button"
            className="font-medium text-primary"
            onClick={() => setInstructions(false)}
          >
            Close
          </button>
        </div>
      )}
    </>
  );
}

export function AccountMenu({
  account,
  onSignOut,
}: {
  account: AccountProfile;
  onSignOut: () => void;
}) {
  const { session, sync } = useAuth();
  const online = useOnline();
  const textbooks = useTextbookOfflineStatus();
  const authorized = online && !!session;
  const status =
    sync.state === "storage"
      ? "Storage unavailable"
      : sync.state === "incomplete"
        ? "Synchronization incomplete"
        : !online
          ? "Offline — local learning available"
          : !authorized
            ? "Online verification required"
            : textbooks === "preparing"
              ? "Preparing offline content"
              : sync.state === "syncing"
                ? "Synchronizing learning data"
                : sync.pending
                  ? "Changes waiting to sync"
                  : textbooks === "ready" && sync.prepared
                    ? "Ready for offline learning"
                    : "Synchronization incomplete";
  const meta = account.user_metadata ?? {};
  const name = (meta.full_name as string) || account.email || "";
  const avatar = meta.avatar_url as string | undefined;
  const [q, setQ] = useState<TutorQuota | null>(null);
  const [eq, setEq] = useState<{
    role: string;
    limit: number;
    used: number;
    extra?: number;
  } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const { unread, reload: reloadUnread } = useSupportUnread(authorized ? account.id : undefined);
  const [buyOpenRaw, setBuyOpenRaw] = useState(false);
  const buyOpen = buyOpenRaw;
  const setBuyOpen = (o: boolean) => {
    if (o) setMenuOpen(false);
    setBuyOpenRaw(o);
  };

  const load = useCallback(async () => {
    const [t, e] = await Promise.all([
      supabase.rpc("tutor_quota" as never),
      supabase.rpc("exam_quota"),
    ]);
    setQ((t.data as unknown as TutorQuota) ?? null);
    setEq((e.data as unknown as typeof eq) ?? null);
  }, []);

  const bonus = q?.bonus_left ?? 0;
  const left = q?.daily_left ?? 0;
  const limit = q?.daily_limit ?? 0;
  const examLimit = eq?.limit ?? 0;
  const examLeft = Math.max(0, examLimit - (eq?.used ?? 0));
  const examExtra = eq?.extra ?? 0;

  return (
    <>
      <Popover
        open={menuOpen}
        onOpenChange={(o) => {
          setMenuOpen(o);
          if (o && authorized) void load();
        }}
      >
        <PopoverTrigger asChild>
          <button
            aria-label="Account"
            className="relative ml-1 rounded-full p-0.5 ring-2 ring-primary/30 shadow-sm transition hover:ring-primary/60 focus:outline-none focus-visible:ring-primary"
          >
            {avatar ? (
              <img
                src={avatar}
                alt={name}
                className="h-8 w-8 rounded-full"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                {name.charAt(0).toUpperCase()}
              </span>
            )}
            {unread > 0 && (
              <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-background bg-destructive" />
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="w-72 max-w-[calc(100vw-1rem)] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto rounded-2xl p-0"
        >
          <div className="p-4">
            <div className="truncate font-semibold">{name}</div>
            <div className="truncate text-xs text-muted-foreground">{account.email}</div>
          </div>
          <div className="mx-3 mb-3 space-y-1 rounded-xl border p-3 text-xs" role="status">
            <p className="font-semibold">{status}</p>
            <p>
              Textbooks ·{" "}
              {textbooks === "ready"
                ? "Prepared"
                : textbooks === "preparing"
                  ? "Preparing"
                  : "Incomplete"}
            </p>
            <p>
              Exam papers, grammar, practice sets and progress ·{" "}
              {sync.prepared ? "Prepared" : "Incomplete"}
            </p>
            {sync.pending && <p>Changes waiting to sync</p>}
          </div>
          {authorized && (
            <div className="mx-3 mb-3 rounded-2xl border border-border bg-gradient-to-br from-muted/60 to-card p-3">
              {q?.unlimited ? (
                <p className="py-6 text-center text-sm font-medium text-primary">
                  🎓 အကန့်အသတ်မရှိ
                </p>
              ) : (
                <div className="flex justify-around">
                  <div className="flex flex-col items-center gap-1">
                    <Ring
                      value={left}
                      max={limit}
                      label={`${left}/${limit}`}
                      sub="💬 AI Tutor"
                      icon={<Zap className="h-4 w-4" />}
                    />
                    <span className="text-[10px] font-semibold text-amber-500">
                      +{bonus} AI Credits
                    </span>
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <Ring
                      value={examLeft}
                      max={examLimit}
                      label={`${examLeft}/${examLimit}`}
                      sub="📑 Exam Credits"
                      icon={<FileText className="h-4 w-4" />}
                      glow
                    />
                    <span className="text-[10px] font-semibold text-amber-500">
                      +{examExtra} Bonus Exams
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
          {authorized && !q?.unlimited && (
            <div className="px-3 pb-3">
              <button
                onClick={() => setBuyOpen(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
              >
                <CreditCard className="h-4 w-4" /> Credit ဝယ်ယူရန် / Top Up
              </button>
            </div>
          )}
          <Link
            to="/progress"
            onClick={() => setMenuOpen(false)}
            className="flex w-full items-center gap-3 border-t border-border px-4 py-3 text-sm hover:bg-muted"
          >
            <span className="rounded-lg bg-primary/10 p-1.5 text-primary">
              <BarChart3 className="h-4 w-4" />
            </span>
            <span className="flex-1 text-left">
              My Progress
              <span className="block text-[11px] text-muted-foreground">တိုးတက်မှု မှတ်တမ်း</span>
            </span>
          </Link>
          <InstallAppMenuItem onSelect={() => setMenuOpen(false)} />
          {authorized && (
            <button
              onClick={() => {
                setMenuOpen(false);
                setHelpOpen(true);
              }}
              className="flex w-full items-center gap-3 border-t border-border px-4 py-3 text-sm hover:bg-muted"
            >
              <span className="rounded-lg bg-primary/10 p-1.5 text-primary">
                <HelpIcon />
              </span>
              <span className="flex-1 text-left">
                အကူအညီနှင့် အကြံပြုချက်
                <span className="block text-[11px] text-muted-foreground">Help & Feedback</span>
              </span>
              {unread > 0 && (
                <span className="rounded-full bg-destructive px-2 text-xs text-destructive-foreground">
                  {unread}
                </span>
              )}
            </button>
          )}
          <button
            onClick={onSignOut}
            className="flex w-full items-center gap-2 border-t border-border px-4 py-3 text-sm text-destructive hover:bg-muted"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </PopoverContent>
      </Popover>
      <Dialog
        open={buyOpen}
        onOpenChange={(o) => {
          setBuyOpen(o);
          if (!o) void load();
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>💳 Credit ဝယ်ယူရန်</DialogTitle>
          </DialogHeader>
          {authorized && <TopupPanel kind="tutor" showTabs />}
        </DialogContent>
      </Dialog>
      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <HelpIcon /> အကူအညီနှင့် အကြံပြုချက်
            </DialogTitle>
          </DialogHeader>
          {authorized && helpOpen && <SupportThread userId={account.id} onRead={reloadUnread} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
