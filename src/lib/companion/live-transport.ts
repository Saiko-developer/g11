import { supabase } from "@/integrations/supabase/client";

export type CompanionLiveContext = {profile: import('./companion').LearningProfile;resumeAwake?:boolean;history?:{role:"user"|"assistant";text:string}[]};

// WebSocket-shaped adapter; HTTP stream receives provider frames, ordered POSTs send audio.
export class CompanionLiveTransport {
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
  private sequence = 0;
  private streamFailure = "";
  private lastHeartbeat = 0;
  private endpoint = "/api/companion-live-relay?action=";
  constructor(popup: CompanionLiveContext) { void this.connect(popup); }
  private async connect(popup: CompanionLiveContext) {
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
            if (message.relayError) {this.streamFailure=String(message.relayError);throw new Error(this.streamFailure);}
            if(message.relayHeartbeat){this.lastHeartbeat=Date.now();continue;}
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
    if(this.bufferedAmount>256000){this.fail("Cloud audio queue overflow.");return;}
    void this.flush();
  }
  private async flush() {
    if (this.flushing) return;
    this.flushing = true;
    try {
      while (this.queue.length && !this.abort.signal.aborted) {
        await new Promise<void>(resolve=>setTimeout(resolve,80));
        if(this.abort.signal.aborted) return;
        const batch = this.queue.splice(0, 8);
        const payload=JSON.stringify({sequence:this.sequence,frames:batch.map(frame=>JSON.parse(frame))});
        const upload=()=>fetch(this.endpoint+"send",{method:"POST",headers:{"x-companion-session":this.id,"Content-Type":"application/json"},body:payload,signal:this.abort.signal});
        let response:Response|undefined;
        for(let attempt=0;attempt<3;attempt++){
          try{response=await upload();if(response.ok||attempt===2)break;const detail=response.status===409?await response.clone().json().catch(()=>null):null;const retryable=response.status>=500||(response.status===409&&detail?.code==="SESSION_MISSING");if(!retryable)break;await response.body?.cancel().catch(()=>{});}catch(error){if(this.abort.signal.aborted||attempt===2)throw error;}
          await new Promise<void>(resolve=>setTimeout(resolve,attempt===0?200:500));if(this.abort.signal.aborted)return;
        }
        if(!response)throw Error("Cloud audio upload did not return a response.");
        if (!response.ok) {
          const detail = await response.json().catch(() => null) as { code?: string;reason?:string } | null;
          if(detail?.code==="SESSION_ENDED"&&typeof detail.reason==="string")throw Error(detail.reason.slice(0,200));
          if(detail?.code==="SESSION_MISSING"){await new Promise<void>(resolve=>setTimeout(resolve,700));if(this.abort.signal.aborted)return;throw Error(this.streamFailure||"Live relay session unavailable. "+(this.lastHeartbeat&&Date.now()-this.lastHeartbeat<10000?"Audio request could not reach the active relay.":"Relay stream may have expired.")+" Activate again.");}
          const code = detail?.code && /^[A-Z_]{1,32}$/.test(detail.code) ? " [" + detail.code + "]" : "";
          throw new Error("Cloud audio upload failed (HTTP " + response.status + ")" + code + ".");
        }
        this.sequence++;
        this.bufferedAmount -= batch.reduce((sum, frame) => sum + frame.length, 0);
      }
    } catch (error) { if (!this.abort.signal.aborted) this.fail(error instanceof Error ? error.message : "Cloud upload failed."); }
    finally { this.flushing = false; }
  }
  private fail(reason: string) { this.close(); this.onerror?.(); this.onclose?.({ code: 1011, reason }); }
  close() {
    if (this.readyState === WebSocket.CLOSED) return;
    this.readyState = WebSocket.CLOSED; this.abort.abort(); this.queue = []; this.bufferedAmount = 0;
    if (this.id) void fetch(this.endpoint + "close", { method: "POST", headers: { "x-companion-session": this.id }, keepalive: true }).catch(() => {});
  }
}
