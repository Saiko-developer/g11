import { expect, it, vi } from "vitest";
import { withPreviewRetry } from "./api-auth-fetch";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: vi.fn() } } }));

const refusal = () =>
  new Response("Dev server returned 503 for POST /api/tts before the app handler ran.", { status: 503 });

it("resends a speech request the preview refused before the app ran", async () => {
  const send = vi.fn().mockResolvedValueOnce(refusal()).mockResolvedValueOnce(new Response("audio"));
  const response = await withPreviewRetry(send);
  expect(await response.text()).toBe("audio");
  expect(send).toHaveBeenCalledTimes(2);
}, 10000);

it("does not resend a failure the app itself returned", async () => {
  const send = vi.fn().mockResolvedValue(Response.json({ error: "quota" }, { status: 503 }));
  const response = await withPreviewRetry(send);
  expect(response.status).toBe(503);
  expect(send).toHaveBeenCalledTimes(1);
});

it("gives up after two resends", async () => {
  const send = vi.fn().mockImplementation(async () => refusal());
  const response = await withPreviewRetry(send);
  expect(response.status).toBe(503);
  expect(send).toHaveBeenCalledTimes(3);
}, 15000);

it("waits and rejoins a clip another request is preparing", async () => {
  const busy = new Response("preparing", { status: 429, headers: { "Retry-After": "2", "X-Grade11-Audio-Cache": "busy" } });
  const send = vi.fn().mockResolvedValueOnce(busy).mockResolvedValueOnce(new Response("audio"));
  const response = await withPreviewRetry(send);
  expect(await response.text()).toBe("audio");
  expect(send).toHaveBeenCalledTimes(2);
}, 10000);

it("does not resend a provider quota 429", async () => {
  const send = vi.fn().mockResolvedValue(Response.json({ error: "quota" }, { status: 429 }));
  const response = await withPreviewRetry(send);
  expect(response.status).toBe(429);
  expect(send).toHaveBeenCalledTimes(1);
});
