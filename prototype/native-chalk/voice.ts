// Upstream Chalk (Neeraj Sharma, MIT), commit 32a75b6. See docs/third-party/chalk-MIT.txt.
"use client"

/**
 * Two narration engines with the same contract. Both report their position in
 * "1x seconds" into the current segment so the timeline is independent of the
 * playback speed.
 *
 *  - AiVoice: verified Gemini Live WAV per segment via /api/native-chalk.
 *    Exact durations, precise seeking.
 *  - BrowserVoice: the browser's speechSynthesis. Free and offline-capable,
 *    but durations are estimated and corrected with word-boundary events.
 */


import { estimateDuration } from "./timeline"
import {pilotFetch} from "./request"

export class VoiceUnavailableError extends Error {}

export interface VoiceEngine {
  readonly kind: "ai" | "browser"
  /** Known duration of a narration in seconds, if measured. */
  durationOf(text: string): number | undefined
  /** Warm the cache. Resolves with the measured duration (AI voice only). */
  prepare(text: string): Promise<number | undefined>
  /** Start speaking `text` from `offset` seconds. Resolves once audio starts. */
  start(text: string, offset: number, rate: number, onEnd: () => void): Promise<void>
  stop(): void
  position(): number
  setRate(rate: number): void
}

type Prepared = { url: string; duration: number }

export class AiVoice implements VoiceEngine {
  readonly kind = "ai" as const
  private cache = new Map<string, Promise<Prepared>>()
  private durations = new Map<string, number>()
  private el: HTMLAudioElement | null = null
  private currentUrl = ""
  private generation = 0
  private ended = () => {}
  private voiceTicket?:string
  private abort = new AbortController()
  private urls = new Set<string>()
  setTicket(ticket?:string){this.voiceTicket=ticket}
  private published?:{id:string;texts:string[];clipId?:string}
  setPublished(id:string|undefined,texts:string[],clipId?:string){this.published=id?{id,texts,clipId}:undefined}

  private audio() {
    if (!this.el) {
      this.el = new Audio()
      this.el.preload = "auto"
      this.el.addEventListener("ended", () => this.ended())
    }
    return this.el
  }

  durationOf(text: string) {
    return this.durations.get(text)
  }

  prepare(text: string) {
    return this.load(text).then((p) => p.duration)
  }

  private load(text: string): Promise<Prepared> {
    let p = this.cache.get(text)
    if (!p) {
      p = (async () => {
        // Server cache is the authority. Private follow-ups never enter persistent browser storage.
        const published=this.published;
        const res=await pilotFetch(published?"published-voice":"voice",published?{id:published.id,segment:published.texts.indexOf(text),clipId:published.clipId}:{text,voiceTicket:this.voiceTicket},()=>!this.abort.signal.aborted,this.abort.signal)
        if (!res.ok) {
          const failure=await res.json().catch(()=>({})) as {error?:string;attempts?:{model:string;reason:string;ms:number}[]}
          const attempts=Array.isArray(failure.attempts)?failure.attempts:[]
          const detail={status:res.status,attempts,error:typeof failure.error==="string"?failure.error.slice(0,400):"Voice request failed"}
          window.dispatchEvent(new CustomEvent("saya-chalk-voice",{detail}))
          const message=attempts.length?attempts.map(a=>a.model+": "+a.reason).join(" · "):detail.error+" (HTTP "+res.status+")"
          throw new VoiceUnavailableError(message)
        }
        const blob = await res.blob()
        if(this.abort.signal.aborted)throw new VoiceUnavailableError("Lesson closed")
        const detail = {model:res.headers.get("x-voice-model"),cache:res.headers.get("x-voice-cache"),
          latencyMs:res.headers.get("x-voice-ms"),generationMs:res.headers.get("x-voice-generation-ms"),attempts:res.headers.get("x-voice-attempts")}
        const url = URL.createObjectURL(blob)
        this.urls.add(url)
        const duration = await measure(url).catch(e=>{this.urls.delete(url);URL.revokeObjectURL(url);throw e})
        if(this.abort.signal.aborted)throw new VoiceUnavailableError("Lesson closed")
        this.durations.set(text, duration)
        window.dispatchEvent(new CustomEvent("saya-chalk-voice",{detail:{...detail,duration}}))
        return { url, duration }
      })()
      p.catch(() => this.cache.delete(text))
      this.cache.set(text, p)
    }
    return p
  }

  async start(text: string, offset: number, rate: number, onEnd: () => void) {
    const generation = ++this.generation
    const { url } = await this.load(text)
    if (generation !== this.generation) return
    const el = this.audio()
    this.ended = onEnd
    if (this.currentUrl !== url) {
      el.src = url
      this.currentUrl = url
    }
    el.currentTime = Math.min(Math.max(0,offset),Math.max(0,(this.durations.get(text)??offset)-0.01))
    el.playbackRate = rate
    await el.play()
  }

  stop() {
    this.generation++
    this.ended = () => {}
    this.el?.pause()
  }

  dispose() {
    this.stop()
    this.abort.abort()
    this.el?.removeAttribute("src")
    for(const url of this.urls)URL.revokeObjectURL(url)
    this.urls.clear()
    this.cache.clear()
    this.durations.clear()
  }

  position() {
    return this.el?.currentTime ?? 0
  }

  setRate(rate: number) {
    if (this.el) this.el.playbackRate = rate
  }
}

function measure(url: string) {
  return new Promise<number>((resolve) => {
    const a = new Audio()
    a.preload = "metadata"
    let settled=false
    const finish=(duration:number)=>{if(settled)return;settled=true;clearTimeout(timer);a.removeAttribute("src");resolve(duration)}
    const done = () => finish(Number.isFinite(a.duration) && a.duration > 0 ? a.duration : 0)
    const timer=setTimeout(()=>finish(0),8000)
    a.addEventListener("loadedmetadata", done, { once: true })
    a.addEventListener("error", () => finish(0), { once: true })
    a.src = url
  }).then((d) => { if (!d) throw new Error("Audio metadata unavailable"); return d })
}

/** Picks the most natural-sounding English voice the browser offers. */
function pickVoice() {
  const voices = typeof speechSynthesis !== "undefined" ? speechSynthesis.getVoices() : []
  const en = voices.filter((v) => v.lang?.toLowerCase().startsWith("en"))
  const prefs = [/natural/i, /google us english/i, /samantha/i, /aria/i, /jenny/i, /google uk english female/i, /daniel/i]
  for (const re of prefs) {
    const v = en.find((x) => re.test(x.name))
    if (v) return v
  }
  return en.find((v) => v.default) ?? en[0] ?? null
}

export class BrowserVoice implements VoiceEngine {
  readonly kind = "browser" as const
  private token = 0
  private text = ""
  private startPos = 0
  private startedAt = 0
  private rate = 1
  private anchorPos: number | null = null
  private anchorAt = 0
  private dur = 1

  static supported() {
    return typeof window !== "undefined" && "speechSynthesis" in window
  }

  durationOf(text: string) {
    return estimateDuration(text)
  }

  prepare(text: string) {
    return Promise.resolve(estimateDuration(text))
  }

  async start(text: string, offset: number, rate: number, onEnd: () => void) {
    if (!BrowserVoice.supported()) throw new VoiceUnavailableError("No speech synthesis")
    const tok = ++this.token
    speechSynthesis.cancel()
    this.text = text
    this.rate = rate
    this.dur = estimateDuration(text)

    // Start from the word nearest to `offset`.
    let from = Math.floor((offset / this.dur) * text.length)
    from = Math.max(0, Math.min(text.length, from))
    while (from > 0 && /\S/.test(text[from - 1])) from--
    const rest = text.slice(from)
    this.startPos = (from / Math.max(1, text.length)) * this.dur
    this.anchorPos = null

    // Speak sentence by sentence: Chrome silently stops long utterances.
    const sentences = rest.match(/[^.!?]+[.!?]*\s*/g) ?? [rest]
    const voice = pickVoice()
    let base = from
    await new Promise((r) => setTimeout(r, 30)) // let cancel() settle (Chrome)
    if (tok !== this.token) return
    sentences.forEach((s, i) => {
      const u = new SpeechSynthesisUtterance(s)
      if (voice) u.voice = voice
      u.rate = rate
      const offsetChars = base
      u.onboundary = (e) => {
        if (tok !== this.token || e.name !== "word") return
        this.anchorPos = ((offsetChars + e.charIndex) / text.length) * this.dur
        this.anchorAt = performance.now()
      }
      if (i === sentences.length - 1) {
        u.onend = () => {
          if (tok === this.token) onEnd()
        }
      }
      base += s.length
      speechSynthesis.speak(u)
    })
    this.startedAt = performance.now()
  }

  stop() {
    this.token++
    if (BrowserVoice.supported()) speechSynthesis.cancel()
  }

  position() {
    const now = performance.now()
    const est =
      this.anchorPos !== null
        ? this.anchorPos + ((now - this.anchorAt) / 1000) * this.rate
        : this.startPos + ((now - this.startedAt) / 1000) * this.rate
    return Math.min(est, this.dur * 0.99)
  }

  setRate(rate: number) {
    this.rate = rate
  }
}
