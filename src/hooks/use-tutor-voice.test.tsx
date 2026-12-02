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

it("plays the first chunk before the second is ready, uses media events to advance, then replays from memory", async () => {
  let delivery: (response: Response) => void = () => {};
  fetchVoice.mockImplementation(async (_url, request) => {
    const { token, action } = JSON.parse(request.body);
    if (action === "audio")
      return token === "first"
        ? audio()
        : new Promise<Response>((resolve) => {
            delivery = resolve;
          });
    return new Response(null, { status: 204 });
  });
  const { result } = renderHook(useTutorVoice);
  act(() => {
    void result.current.start("message", ticket, performance.now());
  });
  const player = Player.latest;
  await waitFor(() => expect(player.play).toHaveBeenCalledTimes(1));
  expect(audioRequests()).toEqual(["first"]);
  act(() => player.onplaying?.());
  await waitFor(() => expect(audioRequests()).toEqual(["first", "second"]));
  expect(result.current.state).toMatchObject({ phase: "playing", scene: 0 });

  act(() => result.current.pauseOrResume());
  expect(result.current.state?.phase).toBe("paused");
  act(() => result.current.pauseOrResume());
  expect(player.play).toHaveBeenCalledTimes(2);
  act(() => player.onplaying?.());
  act(() => player.onended?.());
  expect(result.current.state).toMatchObject({ phase: "buffering", scene: 0 });
  act(() => delivery(audio()));
  await waitFor(() => expect(player.play).toHaveBeenCalledTimes(3));
  expect(result.current.state?.scene).toBe(0);
  act(() => player.onplaying?.());
  expect(result.current.state).toMatchObject({ phase: "playing", scene: 1 });
  act(() => player.onended?.());
  await waitFor(() => expect(result.current.state?.phase).toBe("complete"));

  act(() => {
    void result.current.start("message", ticket);
  });
  await waitFor(() => expect(Player.latest.play).toHaveBeenCalledOnce());
  expect(audioRequests()).toEqual(["first", "second"]);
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
