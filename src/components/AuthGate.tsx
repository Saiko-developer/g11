import { installApiAuthFetch } from "@/lib/api-auth-fetch";
import {
  OFFLINE_WINDOW,
  pendingOperations,
  restoreGrant,
  setLearningOwner,
  storeGrant,
  validOfflineGrant,
  type AccountProfile,
  type OfflineGrant,
} from "@/lib/offline-learning";
import { initialSyncStatus, startLearningSync, type SyncStatus } from "@/lib/learning-sync";
import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Lock, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { safeAuthDestination } from "@/lib/auth-redirect";

type Access = { status: string; suspended_until: string | null; is_admin: boolean };
type Ctx = {
  session: Session | null;
  account: AccountProfile | null;
  access: Access | null;
  ready: boolean;
  sync: SyncStatus;
  signOut: () => Promise<void>;
};
const AuthCtx = createContext<Ctx>({
  session: null,
  account: null,
  access: null,
  ready: false,
  sync: initialSyncStatus,
  signOut: async () => {},
});
export const useAuth = () => useContext(AuthCtx);
const AUTH_FENCE = "academy-account-change";

function announceAccountChange() {
  try {
    localStorage.setItem(AUTH_FENCE, crypto.randomUUID());
  } catch {
    /* SDK events still reach the tab. */
  }
}

async function bounded<T>(promise: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error("Account verification timed out")), 10_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function AuthGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [grant, setGrant] = useState<OfflineGrant>();
  const [access, setAccess] = useState<Access | null>(null);
  const [sync, setSync] = useState(initialSyncStatus);
  const currentGrant = useRef<OfflineGrant | undefined>(undefined);
  const invalidate = useRef<() => void>(() => {});
  const account = grant?.account ?? null;

  useEffect(() => {
    installApiAuthFetch();
    let alive = true;
    let revision = 0;
    let seenSession: Session | null = null;
    let lastVerified = 0;
    let initialized = false;
    let revoked = false;
    let blocked = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let expiry: ReturnType<typeof setTimeout> | undefined;

    const applyGrant = (next?: OfflineGrant) => {
      const previous = currentGrant.current?.account.id;
      currentGrant.current = next;
      setLearningOwner(next?.account.id);
      setGrant(next);
      setReady(true);
      clearTimeout(expiry);
      if (next) {
        expiry = setTimeout(
          () => {
            setSession(null);
            setAccess(null);
            applyGrant();
          },
          Math.max(0, next.verifiedAt + OFFLINE_WINDOW - Date.now()),
        );
      }
      if (previous && previous !== next?.account.id) {
        void queryClient.cancelQueries();
        queryClient.clear();
        setSync(initialSyncStatus);
      }
    };

    function revoke(broadcast: boolean) {
      revision++;
      revoked = true;
      seenSession = null;
      blocked = false;
      lastVerified = 0;
      clearTimeout(retryTimer);
      setSession(null);
      setAccess(null);
      applyGrant();
      void storeGrant().catch(() => {});
      if (broadcast) announceAccountChange();
    }
    invalidate.current = () => revoke(true);

    const restored = restoreGrant().then(
      (stored) => {
        if (!alive || revoked || blocked) return;
        if (
          validOfflineGrant(stored) &&
          (!seenSession || seenSession.user.id === stored?.account.id)
        ) {
          applyGrant(stored);
        } else {
          setReady(true);
        }
      },
      () => {
        if (alive) setReady(true);
      },
    );

    async function verify(candidate: Session | null, version: number) {
      await restored;
      if (!alive || version !== revision || revoked) return;
      if (!candidate || !navigator.onLine) {
        setSession(null);
        return;
      }
      const live = () => alive && version === revision && navigator.onLine && !revoked;
      try {
        const result = await bounded(supabase.auth.getUser(candidate.access_token));
        if (!live()) return;
        if (result.error) {
          if ([401, 403, 404].includes(result.error.status ?? 0)) {
            // Refresh a legitimately expired token once through the SDK before interpreting rejection.
            if (
              (candidate.expires_at ?? 0) <= Date.now() / 1000 + 5 &&
              result.error.status === 401
            ) {
              const refreshed = await bounded(supabase.auth.refreshSession());
              if (!live()) return;
              if (
                refreshed.data.session &&
                refreshed.data.session.access_token !== candidate.access_token
              ) {
                queueVerification(refreshed.data.session);
                return;
              }
              if (!refreshed.error || [400, 401, 403, 404].includes(refreshed.error.status ?? 0))
                revoke(true);
              else throw refreshed.error;
            } else revoke(true);
            return;
          }
          throw result.error;
        }
        const user = result.data.user;
        if (!user || user.id !== candidate.user.id) {
          revoke(true);
          return;
        }
        const resultAccess = await supabase
          .rpc("my_access")
          .abortSignal(AbortSignal.timeout(10_000));
        if (!live()) return;
        if (resultAccess.error) {
          if ([401, 403].includes(resultAccess.status)) revoke(true);
          else throw resultAccess.error;
          return;
        }
        const nextAccess = resultAccess.data as unknown as Access | null;
        if (nextAccess?.status !== "active") {
          revoke(true);
          blocked = nextAccess?.status === "suspended";
          if (blocked) setAccess(nextAccess);
          return;
        }
        const metadata = user.user_metadata ?? {};
        const next: OfflineGrant = {
          account: {
            id: user.id,
            email: user.email,
            user_metadata: {
              full_name: typeof metadata.full_name === "string" ? metadata.full_name : undefined,
              avatar_url: typeof metadata.avatar_url === "string" ? metadata.avatar_url : undefined,
            },
          },
          verifiedAt: Date.now(),
        };
        // Initiate the durable write before any other browser event can revoke this verification.
        void storeGrant(next).catch(() => {});
        lastVerified = next.verifiedAt;
        setSession(candidate);
        setAccess(nextAccess);
        applyGrant(next);
        try {
          const nextPath = safeAuthDestination(localStorage.getItem("postLoginRedirect"));
          localStorage.removeItem("postLoginRedirect");
          if (nextPath && window.location.pathname !== nextPath)
            void router.navigate({ to: nextPath, replace: true });
        } catch {
          /* The verified account remains available without redirect storage. */
        }
      } catch {
        if (live()) {
          setSession(null);
          setAccess(null);
          clearTimeout(retryTimer);
          retryTimer = setTimeout(() => {
            if (!document.hidden) queueVerification(seenSession, true);
          }, 30_000);
        }
      }
    }

    function queueVerification(candidate: Session | null, force = false) {
      if (
        !force &&
        candidate &&
        candidate.access_token === seenSession?.access_token &&
        lastVerified
      )
        return;
      if (
        candidate &&
        currentGrant.current &&
        candidate.user.id !== currentGrant.current.account.id
      ) {
        applyGrant();
        setSession(null);
        setAccess(null);
        void storeGrant().catch(() => {});
      }
      seenSession = candidate;
      const version = ++revision;
      setTimeout(() => {
        if (alive) void verify(candidate, version);
      }, 0);
    }

    const { data: subscription } = supabase.auth.onAuthStateChange((event, candidate) => {
      initialized = true;
      if (event === "SIGNED_OUT") {
        // Retryable refresh failures retain the SDK session. Terminal refresh failures and
        // explicit sign-out remove it and revoke the offline grant on this device.
        if (!revoked) revoke(false);
        void router.invalidate();
        return;
      }
      if (candidate && event === "SIGNED_IN") revoked = false;
      if (candidate && (event === "USER_UPDATED" || candidate.user.id !== seenSession?.user.id)) {
        blocked = false;
        void queryClient.invalidateQueries();
      }
      queueVerification(candidate);
    });

    const reconnect = () => {
      const start = revision;
      void bounded(supabase.auth.getSession())
        .then(({ data, error }) => {
          if (!alive || start !== revision) return;
          if (error && [400, 401, 403, 404].includes(error.status ?? 0)) revoke(true);
          else queueVerification(data.session ?? seenSession, true);
        })
        .catch(() => {});
    };
    const foreground = () => {
      if (document.hidden) return;
      if (!navigator.onLine) {
        if (!validOfflineGrant(currentGrant.current)) applyGrant();
      } else if (Date.now() - lastVerified >= 120_000) reconnect();
    };
    const offline = () => {
      revision++;
      setSession(null);
      setAccess(null);
      if (!validOfflineGrant(currentGrant.current)) applyGrant();
    };
    const accountChanged = (event: StorageEvent) => {
      if (event.key === AUTH_FENCE && !revoked) revoke(false);
    };
    window.addEventListener("online", reconnect);
    window.addEventListener("offline", offline);
    window.addEventListener("storage", accountChanged);
    document.addEventListener("visibilitychange", foreground);
    void bounded(supabase.auth.getSession())
      .then(({ data }) => {
        if (alive && !initialized) queueVerification(data.session);
      })
      .catch(() => {});
    return () => {
      alive = false;
      clearTimeout(expiry);
      clearTimeout(retryTimer);
      subscription.subscription.unsubscribe();
      window.removeEventListener("online", reconnect);
      window.removeEventListener("offline", offline);
      window.removeEventListener("storage", accountChanged);
      document.removeEventListener("visibilitychange", foreground);
    };
  }, [router, queryClient]);

  const uid = account?.id;
  const authorized = !!session;
  useEffect(() => {
    if (!uid) return;
    return startLearningSync(uid, authorized, setSync);
  }, [uid, authorized]);

  const signOut = async () => {
    if (uid) {
      let pending = false;
      try {
        pending = (await pendingOperations(uid, 1)).length > 0;
      } catch {
        pending = true;
      }
      if (
        pending &&
        !window.confirm(
          "Some learning changes may still need to sync. Sign out and keep them on this device for your next sign-in?",
        )
      )
        return;
    }
    invalidate.current();
    try {
      localStorage.removeItem("postLoginRedirect");
    } catch {
      /* SDK handles its own storage. */
    }
    void supabase.auth
      .signOut({ scope: "local" })
      .catch(() => toast.error("Could not contact the sign-out service."));
    await router.navigate({ to: "/", replace: true });
  };

  if (access?.status === "suspended") return <BlockedScreen access={access} onSignOut={signOut} />;
  return (
    <AuthCtx.Provider value={{ session, account, access, ready, sync, signOut }}>
      <Fragment key={uid ?? "guest"}>{children}</Fragment>
    </AuthCtx.Provider>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
      <section className="w-full max-w-md rounded-2xl border border-border bg-card p-7 text-center shadow-sm">
        {children}
      </section>
    </main>
  );
}

function BlockedScreen({ access, onSignOut }: { access: Access; onSignOut: () => void }) {
  return (
    <Shell>
      <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
        <Lock className="h-7 w-7" />
      </div>
      <h1 className="text-xl font-bold">သင့်အကောင့်ကို ယာယီရပ်ဆိုင်းထားပါသည်</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Your account is suspended. Please contact your teacher.
        {access.suspended_until && (
          <>
            {" "}
            <br />
            Until: {new Date(access.suspended_until).toLocaleDateString()}
          </>
        )}
      </p>
      <Button onClick={onSignOut} variant="outline" className="mt-6">
        <LogOut className="h-4 w-4" /> Sign out
      </Button>
    </Shell>
  );
}
