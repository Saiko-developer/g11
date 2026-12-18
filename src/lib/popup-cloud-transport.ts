import { supabase } from "@/integrations/supabase/client";

export type PopupCloudContext = { jarvis?: true; classroom?: true; grade: 10 | 11 | 12; lesson: string; section: string; speaking?: { unit: number; exercise?: string; backup?: boolean }; tutor?: { question: string; history: string } };

// WebSocket-shaped adapter; HTTP stream receives provider frames, ordered POSTs send audio.
export class PopupCloudTransport {
  readyState: number = WebSocket.CONNECTING;
  bufferedAmount = 0;
  binaryType = "arraybuffer";
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  setupChars = 0;
  private id = "";
  private abort = new AbortController();
  private queue: string[] = [];
  private flushing = false;
  private endpoint = "/api/popup-live-relay?action=";
  constructor(popup: PopupCloudContext) { void this.connect(popup); }
  private async connect(popup: PopupCloudContext) {
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Sign in required.");
      const response = await fetch(this.endpoint + "start", { method: "POST", headers: { Authorization: "Bearer " + data.session.access_token, "Content-Type": "application/json" }, body: JSON.stringify(popup), signal: this.abort.signal });
      if (!response.ok || !response.body) {
        const detail = await response.json().catch(() => null) as { code?: string } | null;
        const code = detail?.code && /^[A-Z_]{1,32}$/.test(detail.code) ? " [" + detail.code + "]" : "";
        throw new Error("Cloud relay start failed (HTTP " + response.status + ")" + code + ".");
      }
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let pending = "";
      try {
        while (!this.abort.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          pending += decoder.decode(value, { stream: true });
          if (pending.length > 2000000) throw new Error("Cloud relay frame too large.");
          let pos: number;
          while ((pos = pending.indexOf("\n")) >= 0) {
            const line = pending.slice(0, pos); pending = pending.slice(pos + 1);
            if (!line) continue;
            const message = JSON.parse(line);
            if (message.relayError) throw new Error(String(message.relayError));
            if (message.relaySession) { this.id = message.relaySession; this.setupChars = message.setupChars; this.readyState = WebSocket.OPEN; this.onopen?.(); }
            else this.onmessage?.({ data: line });
          }
        }
      } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
      if (!this.abort.signal.aborted) throw new Error("Cloud relay stream ended.");
    } catch (error) { if (!this.abort.signal.aborted) this.fail(error instanceof Error ? error.message : "Cloud relay failed."); }
  }
  send(frame: string) {
    if (this.readyState !== WebSocket.OPEN) return;
    this.queue.push(frame); this.bufferedAmount += frame.length;
    void this.flush();
  }
  private async flush() {
    if (this.flushing) return;
    this.flushing = true;
    try {
      while (this.queue.length && !this.abort.signal.aborted) {
        const batch = this.queue.splice(0, 8);
        const response = await fetch(this.endpoint + "send", { method: "POST", headers: { "x-popup-session": this.id, "Content-Type": "application/json" }, body: "[" + batch.join(",") + "]", signal: this.abort.signal });
        if (!response.ok) {
          const detail = await response.json().catch(() => null) as { code?: string } | null;
          const code = detail?.code && /^[A-Z_]{1,32}$/.test(detail.code) ? " [" + detail.code + "]" : "";
          throw new Error("Cloud audio upload failed (HTTP " + response.status + ")" + code + ".");
        }
        this.bufferedAmount -= batch.reduce((sum, frame) => sum + frame.length, 0);
      }
    } catch (error) { if (!this.abort.signal.aborted) this.fail(error instanceof Error ? error.message : "Cloud upload failed."); }
    finally { this.flushing = false; }
  }
  private fail(reason: string) { this.close(); this.onerror?.(); this.onclose?.({ code: 1011, reason }); }
  close() {
    if (this.readyState === WebSocket.CLOSED) return;
    this.readyState = WebSocket.CLOSED; this.abort.abort(); this.queue = []; this.bufferedAmount = 0;
    if (this.id) void fetch(this.endpoint + "close", { method: "POST", headers: { "x-popup-session": this.id }, keepalive: true }).catch(() => {});
  }
}
