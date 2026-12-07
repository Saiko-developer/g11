import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useTutorVoice } from "./use-tutor-voice";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { access_token: "session" } } }) },
  },
}));

class Player {
  static latest: Player;
  onplaying: (() => void) | null = null;
  onended: (() => void) | null = null;
  onwaiting: (() => void) | null = null;
  src = "";
  ended = false;
  currentTime = 0;
  play = vi.fn(async () => {});
  pause = vi.fn();
  removeAttribute = vi.fn();
  setAttribute = vi.fn();
  load = vi.fn();
  constructor() {
    Player.latest = this;
  }
}

const audio = () => new Response("audio", { headers: { "content-type": "audio/mpeg" } });
const ticket = {
  id: "reply",
  chunks: [
    { token: "first", scene: 0 },
    { token: "second", scene: 1 },
  ],
};
const fetchVoice = vi.fn();
const audioRequests = () =>
  fetchVoice.mock.calls.flatMap(([, request]) => {
    const body = JSON.parse(request.body);
    return body.action === "audio" ? [body.token] : [];
  });

beforeEach(() => {
  vi.stubGlobal("Audio", Player);
  vi.stubGlobal("fetch", fetchVoice.mockReset());
  vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:chunk"), revokeObjectURL: vi.fn() });
});
afterEach(() => vi.unstubAllGlobals());

it("buffers exactly two clips, renders ahead in order and replays without new requests", async () => {
  const deliver = new Map<string, (response: Response) => void>();
  const longTicket = {
    ...ticket,
    chunks: [...ticket.chunks, { token: "third", scene: 1 }, { token: "fourth", scene: 2 }],
  };
  fetchVoice.mockImplementation(async (_url, request) => {
    const { token, action } = JSON.parse(request.body);
    if (action !== "audio") return new Response(null, { status: 204 });
    return new Promise<Response>((resolve) => {
      deliver.set(token, resolve);
    });
  });
  const { result } = renderHook(useTutorVoice);
  act(() => {
    void result.current.start("message", longTicket, performance.now());
  });
  const player = Player.latest;
  await waitFor(() => expect(audioRequests()).toEqual(["first"]));
  act(() => deliver.get("first")?.(audio()));
  await waitFor(() => expect(audioRequests()).toEqual(["first", "second"]));
  expect(player.play).not.toHaveBeenCalled();
  expect(result.current.state).toMatchObject({ phase: "preparing", ready: 1, total: 4 });

  act(() => deliver.get("second")?.(audio()));
  await waitFor(() => expect(player.play).toHaveBeenCalledOnce());
  expect(audioRequests()).toEqual(["first", "second", "third"]);
  act(() => player.onplaying?.());
  expect(result.current.state).toMatchObject({ phase: "playing", scene: 0, chunk: 0 });
  act(() => result.current.pauseOrResume());
  expect(result.current.state?.phase).toBe("paused");
  act(() => result.current.pauseOrResume());
  act(() => player.onended?.());
  await waitFor(() => expect(player.play).toHaveBeenCalledTimes(3));
  act(() => player.onplaying?.());
  expect(result.current.state).toMatchObject({ scene: 1, chunk: 1 });
  act(() => player.onended?.());
  expect(result.current.state?.phase).toBe("buffering");

  act(() => deliver.get("third")?.(audio()));
  await waitFor(() => expect(audioRequests()).toEqual(["first", "second", "third", "fourth"]));
  act(() => deliver.get("fourth")?.(audio()));
  await waitFor(() => expect(player.play).toHaveBeenCalledTimes(4));
  act(() => player.onplaying?.());
  act(() => player.onended?.());
  await waitFor(() => expect(player.play).toHaveBeenCalledTimes(5));
  act(() => player.onplaying?.());
  expect(result.current.state).toMatchObject({ phase: "playing", scene: 2, chunk: 3 });
  act(() => player.onended?.());
  await waitFor(() => expect(result.current.state?.phase).toBe("complete"));

  act(() => {
    void result.current.start("message", longTicket);
  });
  await waitFor(() => expect(Player.latest.play).toHaveBeenCalledOnce());
  expect(audioRequests()).toEqual(["first", "second", "third", "fourth"]);
});

it("blocks stale audio after interruption and prompts for a tap after autoplay rejection", async () => {
  let delivery: (response: Response) => void = () => {};
  fetchVoice.mockImplementation(async (_url, request) => {
    const { token, action } = JSON.parse(request.body);
    if (action !== "audio") return new Response(null, { status: 204 });
    return token === "first"
      ? new Promise<Response>((resolve) => {
          delivery = resolve;
        })
      : audio();
  });
  const { result } = renderHook(useTutorVoice);
  act(() => {
    void result.current.start("old", ticket);
  });
  const stale = Player.latest;
  await waitFor(() => expect(audioRequests()).toEqual(["first"]));
  act(() => {
    void result.current.start("new", { id: "new", chunks: [{ token: "new", scene: 0 }] });
    Player.latest.play.mockRejectedValueOnce(new Error("Autoplay blocked"));
  });
  act(() => delivery(audio()));
  await waitFor(() => expect(result.current.state).toMatchObject({ id: "new", phase: "tap" }));
  expect(stale.play).not.toHaveBeenCalled();
  act(() => result.current.pauseOrResume());
  act(() => Player.latest.onplaying?.());
  expect(result.current.state?.phase).toBe("playing");
  act(() => result.current.stop());
  expect(result.current.state?.phase).toBe("stopped");
});

it("shows the text fallback phase on a provider failure", async () => {
  fetchVoice.mockResolvedValue(new Response(null, { status: 503 }));
  const { result } = renderHook(useTutorVoice);
  act(() => {
    void result.current.start("message", ticket);
  });
  await waitFor(() => expect(result.current.state?.phase).toBe("unavailable"));
  expect(Player.latest.play).not.toHaveBeenCalled();
  expect(audioRequests()).toEqual(["first"]);
});


it("polls the same clip after a preview bridge refusal instead of failing", async () => {
  let refused = false;
  fetchVoice.mockImplementation(async (_url, request) => {
    const { action } = JSON.parse(request.body);
    if (action !== "audio") return new Response(null, { status: 204 });
    if (!refused) {
      refused = true;
      return new Response(
        "Dev server returned 503 for POST /api/tutor-voice before the app handler ran.",
        { status: 503 },
      );
    }
    return audio();
  });
  const { result } = renderHook(useTutorVoice);
  act(() => {
    void result.current.start("message", ticket);
  });
  await waitFor(() => expect(Player.latest.play).toHaveBeenCalled(), { timeout: 6000 });
  expect(result.current.state?.phase).not.toBe("unavailable");
  expect(audioRequests().slice(0, 2)).toEqual(["first", "first"]);
}, 10000);


it("waits out a busy-voice cooldown (429) and plays the same clip", async () => {
  let busy = true;
  fetchVoice.mockImplementation(async (_url, request) => {
    const { action } = JSON.parse(request.body);
    if (action !== "audio") return new Response(null, { status: 204 });
    if (busy) {
      busy = false;
      return Response.json({ state: "retryable" }, { status: 429, headers: { "Retry-After": "2" } });
    }
    return audio();
  });
  const { result } = renderHook(useTutorVoice);
  act(() => {
    void result.current.start("message", ticket);
  });
  await waitFor(() => expect(Player.latest.play).toHaveBeenCalled(), { timeout: 6000 });
  expect(result.current.state?.phase).not.toBe("unavailable");
  expect(audioRequests().slice(0, 2)).toEqual(["first", "first"]);
}, 10000);

it("resumes at the failed clip without requesting the already played prefix", async () => {
  let fail = true;
  const longTicket = { ...ticket, chunks: [...ticket.chunks, { token: "third", scene: 2 }] };
  fetchVoice.mockImplementation(async (_url, request) => {
    const { token, action } = JSON.parse(request.body);
    if (action !== "audio") return new Response(null, { status: 204 });
    if (token === "third" && fail) return new Response(null, { status: 503 });
    return audio();
  });
  const { result } = renderHook(useTutorVoice);
  act(() => { void result.current.start("message", longTicket, performance.now()); });
  await waitFor(() => expect(Player.latest.play).toHaveBeenCalledOnce());
  act(() => Player.latest.onended?.());
  await waitFor(() => expect(Player.latest.play).toHaveBeenCalledTimes(2));
  act(() => Player.latest.onended?.());
  await waitFor(() => expect(result.current.state).toMatchObject({ phase: "unavailable", chunk: 2 }));
  fail = false;
  act(() => { void result.current.start("message", longTicket, undefined, 2); });
  await waitFor(() => expect(Player.latest.play).toHaveBeenCalledOnce());
  expect(audioRequests()).toEqual(["first", "second", "third", "third"]);
  act(() => Player.latest.onended?.());
  await waitFor(() => expect(result.current.state?.phase).toBe("complete"));
});
