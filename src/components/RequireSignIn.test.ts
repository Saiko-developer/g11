import { beforeEach, expect, it, vi } from "vitest";
import { signInWithGoogle } from "./RequireSignIn";

const oauth = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { signInWithOAuth: oauth } },
}));
vi.mock("@/components/AuthGate", () => ({ useAuth: vi.fn() }));

beforeEach(() => {
  oauth
    .mockReset()
    .mockResolvedValue({ data: { url: "https://auth.example/authorize" }, error: null });
});

it("starts native Google OAuth and preserves a same-origin return route", async () => {
  await expect(signInWithGoogle("/mock-exam/2")).resolves.toEqual({
    error: null,
    redirected: true,
  });
  expect(oauth).toHaveBeenCalledWith({
    provider: "google",
    options: {
      redirectTo: new URL("/mock-exam/2", window.location.origin).href,
      queryParams: { prompt: "select_account" },
    },
  });
});

it("rejects an off-site return route before starting OAuth", async () => {
  await expect(signInWithGoogle("https://unrelated.example/")).resolves.toMatchObject({
    error: expect.any(Error),
    redirected: false,
  });
  expect(oauth).not.toHaveBeenCalled();
});

it("returns the native provider error to the existing sign-in UI", async () => {
  const error = new Error("Provider not configured");
  oauth.mockResolvedValue({ data: { url: null }, error });
  await expect(signInWithGoogle()).resolves.toEqual({ error, redirected: false });
});
