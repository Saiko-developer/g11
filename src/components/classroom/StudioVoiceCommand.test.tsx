import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { StudioVoiceCommand } from "./StudioVoiceCommand";
afterEach(() => vi.unstubAllGlobals());
it("records an admin voice command, sends it for transcription and releases the microphone", async () => {
  const stop = vi.fn(),
    onText = vi.fn();
  const old = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop }] })) },
  });
  class FakeRecorder {
    state = "inactive";
    mimeType = "audio/webm";
    ondataavailable?: (x: { data: Blob }) => void;
    onstop?: () => void;
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["test"], { type: this.mimeType }) });
      this.onstop?.();
    }
  }
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ text: "မြားနဲ့ရှင်းပြပါ" }),
  );
  vi.stubGlobal("fetch", fetcher);
  try {
    render(<StudioVoiceCommand skill="grammar" disabled={false} onText={onText} />);
    fireEvent.click(screen.getByRole("button", { name: "Record Burmese / English command" }));
    fireEvent.click(await screen.findByRole("button", { name: "Stop recording" }));
    await waitFor(() => expect(onText).toHaveBeenCalledWith("မြားနဲ့ရှင်းပြပါ"));
    expect(fetcher.mock.calls[0][0]).toContain("skill=grammar&voice=1");
    expect(stop).toHaveBeenCalled();
  } finally {
    if (old) Object.defineProperty(navigator, "mediaDevices", old);
    else Reflect.deleteProperty(navigator, "mediaDevices");
  }
});
