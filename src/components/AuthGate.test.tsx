import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGate, useAuth } from "./AuthGate";

const mocks = vi.hoisted(() => ({
  listener: undefined as undefined | ((event: string, session: unknown) => void),
  navigate: vi.fn(),
  invalidate: vi.fn(),
  getSession: vi.fn(),
  getUser: vi.fn(),
  rpc: vi.fn(),
  signOut: vi.fn(),
  restoreGrant: vi.fn(),
  storeGrant: vi.fn(),
  setLearningOwner: vi.fn(),
  drain: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => {
  const router = { navigate: mocks.navigate, invalidate: mocks.invalidate };
  return { useRouter: () => router };
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      getUser: mocks.getUser,
      signOut: mocks.signOut,
      onAuthStateChange: (cb: typeof mocks.listener) => {
        mocks.listener = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
    rpc: mocks.rpc,
  },
}));

vi.mock("@/lib/offline-learning", async (load) => ({
  ...(await load<typeof import("@/lib/offline-learning")>()),
  restoreGrant: mocks.restoreGrant,
  storeGrant: mocks.storeGrant,
  setLearningOwner: mocks.setLearningOwner,
  pendingOperations: mocks.drain,
}));
vi.mock("@/lib/learning-sync", () => ({
  initialSyncStatus: { state: "waiting", prepared: false, pending: false },
  startLearningSync: () => () => {},
}));

function Account() {
  const { session, account, ready, signOut } = useAuth();
  return (
    <>
      <p>
        {ready
          ? session
            ? "Authenticated"
            : account
              ? "Verified offline account"
              : "Signed out"
          : "Pending"}
      </p>
      <button onClick={() => void signOut()}>Leave</button>
    </>
  );
}
const session = {
  user: { id: "student-id", user_metadata: {} },
  access_token: "test-token",
  expires_at: 4_000_000_000,
};

describe("Root authentication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mocks.getSession.mockResolvedValue({ data: { session: null } });
    mocks.getUser.mockResolvedValue({ data: { user: session.user }, error: null });
    mocks.rpc.mockReturnValue({
      abortSignal: async () => ({ data: { status: "active", is_admin: false }, error: null }),
    });
    mocks.restoreGrant.mockResolvedValue(undefined);
    mocks.storeGrant.mockResolvedValue(undefined);
    mocks.drain.mockResolvedValue([]);
    mocks.signOut.mockResolvedValue({ error: null });
    mocks.navigate.mockResolvedValue(undefined);
  });
  const mount = () => {
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <AuthGate>
          <Account />
        </AuthGate>
      </QueryClientProvider>,
    );
    return client;
  };
  it("returns to admin only after a validated sign-in event", async () => {
    localStorage.setItem("postLoginRedirect", "/admin");
    mount();
    await screen.findByText("Signed out");
    act(() => mocks.listener?.("SIGNED_IN", session));
    await screen.findByText("Authenticated");
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({ to: "/admin", replace: true }),
    );
    expect(mocks.getUser).toHaveBeenCalled();
    expect(localStorage.getItem("postLoginRedirect")).toBeNull();
  });
  it("does not authenticate an invalid restored session", async () => {
    mocks.getSession.mockResolvedValue({ data: { session } });
    mocks.getUser.mockResolvedValue({
      data: { user: null },
      error: Object.assign(new Error("Invalid session"), { status: 401 }),
    });
    mount();
    await screen.findByText("Signed out");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("hides private data and revokes the device grant on sign-out", async () => {
    mocks.getSession.mockResolvedValue({ data: { session } });
    const client = mount();
    await screen.findByText("Authenticated");
    client.setQueryData(["private"], { name: "student" });
    await act(async () => screen.getByRole("button", { name: "Leave" }).click());
    await screen.findByText("Signed out");
    expect(client.getQueryData(["private"])).toBeUndefined();
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(mocks.storeGrant).toHaveBeenLastCalledWith();
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/", replace: true });
  });
  it("restores verified identity without granting an online session during a network failure", async () => {
    mocks.restoreGrant.mockResolvedValue({ account: session.user, verifiedAt: Date.now() });
    mocks.getSession.mockResolvedValue({ data: { session } });
    mocks.getUser.mockResolvedValue({
      data: { user: null },
      error: Error("Connection interrupted"),
    });
    mount();
    await screen.findByText("Verified offline account");
    await waitFor(() => expect(mocks.getUser).toHaveBeenCalled());
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.storeGrant).not.toHaveBeenCalled();
  });
});
