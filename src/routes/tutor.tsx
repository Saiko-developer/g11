import { StudentLearningLayout, type StudyTab } from "@/components/PersonalStudy";
import { OfflineGuard } from "@/components/Offline";
import { RequireSignIn } from "@/components/RequireSignIn";
import { createFileRoute } from "@tanstack/react-router";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, BookOpen, Camera, Languages, Lightbulb, Loader2, Mic, MicOff, Volume2, VolumeX, X } from "lucide-react";
import { compressImageToDataUrl } from "@/lib/compress-image";

import { TutorQuotaBar, tutorFetch } from "@/components/TutorQuotaBar";
import tutorLogo from "@/assets/tutor-logo.png";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputTextarea,
  PromptInputFooter,
  PromptInputSubmit,
  type PromptInputMessage,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Button } from "@/components/ui/button";
import { useTutorVoice } from "@/hooks/use-tutor-voice";
import { useTutorNativeLive } from "@/hooks/use-tutor-native-live";
import {
  parseTutorReply,
  tutorChunkExamples,
  tutorSpokenScenes,
  type TutorVoiceData,
} from "@/lib/tutor/adaptive";
import { useWhisperRecognition } from "@/hooks/use-whisper";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { TutorHistory } from "@/components/TutorHistory";
import { TutorTeachingBoard } from "@/components/tutor/TutorTeachingBoard";

type TutorMessage = UIMessage<unknown, TutorVoiceData>;
const storedVoiceTicket = (message: UIMessage) =>
  (message as TutorMessage).parts.find((part) => part.type === "data-tutor-voice")?.data;
function voiceTicket(message: UIMessage, parsed?: ReturnType<typeof parseTutorReply>) {
  const ticket = storedVoiceTicket(message);
  if (!ticket || ticket.teacherNarration) return ticket;
  const reply =
    parsed ??
    parseTutorReply(message.parts.map((part) => (part.type === "text" ? part.text : "")).join(""));
  const scenes = tutorSpokenScenes(reply);
  if (ticket.chunks.every(({ scene }) => /[\p{L}\p{N}]/u.test(scenes[scene]?.oral ?? ""))) {
    return ticket;
  }
}
const unavailableVoice = (message: UIMessage) =>
  (message as TutorMessage).parts.find((part) => part.type === "data-tutor-voice-status")?.data;
const tutorBody = (mode: "voice" | "text", grade: 10|11|12) => ({ body: { mode, adaptiveTutor: true, grade } });

type TutorSearch = { lesson?: string; category?: string; chat?: string; grade?: 10|11|12 };

export const Route = createFileRoute("/tutor")({
  validateSearch: (search: Record<string, unknown>): TutorSearch => ({
    lesson: typeof search.lesson === "string" ? search.lesson : undefined,
    category: typeof search.category === "string" ? search.category : undefined,
    chat: typeof search.chat === "string" ? search.chat : undefined,
    grade: search.grade===10||search.grade===11||search.grade===12?search.grade:undefined,
  }),
  head: () => ({
    meta: [
      { title: "Sayar Owl — Your Personal AI English Teacher" },
      {
        name: "description",
        content:
          "A patient AI English teacher for everyone learning English, from beginner to advanced. Get grammar explanations, sentence breakdowns, and Myanmar translations.",
      },
      { property: "og:title", content: "Sayar Owl — Your Personal AI English Teacher" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        property: "og:description",
        content:
          "Ask any English question. Sayar Owl explains grammar, structure, and the 'why' — with Myanmar translation when it helps.",
      },
    ],
  }),
  component: () => <OfflineGuard feature="ဆရာဇီးကွက် (AI Tutor)"><TutorWorkspace /></OfflineGuard>,
});

const STARTERS = [
  {
    icon: BookOpen,
    titleKey: "starter.explain.title",
    prompt: "Can you explain this sentence to me? \"If I had studied harder, I would have passed the exam.\"",
  },
  {
    icon: Lightbulb,
    titleKey: "starter.grammar.title",
    prompt: "Please explain the difference between Present Perfect and Past Simple with simple examples.",
  },
  {
    icon: Languages,
    titleKey: "starter.mm.title",
    prompt: "What does \"despite\" mean? Please give me the Myanmar meaning and 2 example sentences.",
  },
];

function makeTitle(messages: UIMessage[]) {
  const first = messages.find((m) => m.role === "user");
  const text = first?.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ").trim() ?? "";
  const clean = text.replace(/\s+/g, " ");
  return clean ? (clean.length > 60 ? clean.slice(0, 60) + "…" : clean) : "ဓာတ်ပုံမေးခွန်း";
}

function TutorWorkspace(){const {grade=10}=Route.useSearch();const navigate=Route.useNavigate();const choose=(tab:StudyTab,studyFrom?:"today"|"roadmap")=>{const area=tab==="learn"?"lessons":tab;if(grade===12)void navigate({to:"/grade-12",search:{area,studyFrom:tab==="study"?studyFrom:undefined}});else if(grade===11)void navigate({to:"/grade-11",hash:tab==="study"&&studyFrom==="roadmap"?"roadmap":tab});else void navigate({to:"/",hash:tab==="study"&&studyFrom==="roadmap"?"roadmap":tab});};return <StudentLearningLayout grade={grade} tab="study" onChange={choose} tutor><RequireSignIn><TutorPage/></RequireSignIn></StudentLearningLayout>;}
function TutorPage() {
  const { chat } = Route.useSearch();
  const navigate = Route.useNavigate();
  // id of the chat the mounted window owns (created in-place → no remount)
  const ownedIdRef = useRef<string | undefined>(chat);
  const [windowKey, setWindowKey] = useState(0);
  const [loaded, setLoaded] = useState<{ id?: string; messages: UIMessage[] } | null>(
    chat ? null : { messages: [] },
  );
  const [historyTick, setHistoryTick] = useState(0);

  useEffect(() => {
    if (chat === ownedIdRef.current && loaded) return;
    ownedIdRef.current = chat;
    if (!chat) {
      setLoaded({ messages: [] });
      setWindowKey((k) => k + 1);
      return;
    }
    let cancelled = false;
    setLoaded(null);
    supabase
      .from("tutor_chats")
      .select("id,messages")
      .eq("id", chat)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) console.error("[history] load", error);
        if (!data) {
          ownedIdRef.current = undefined;
          void navigate({ search: prev=>({grade:prev.grade}), replace: true });
          return;
        }
        setLoaded({ id: data.id, messages: (data.messages as unknown as UIMessage[]) ?? [] });
        setWindowKey((k) => k + 1);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat]);

  const onCreated = useCallback(
    (id: string) => {
      ownedIdRef.current = id;
      setHistoryTick((n) => n + 1);
      void navigate({ search: (prev: TutorSearch) => ({ ...prev, lesson: undefined, category: undefined, chat: id }), replace: true });
    },
    [navigate],
  );

  const history = (
    <TutorHistory
      activeId={chat}
      refreshKey={historyTick}
      onSelect={(id) => void navigate({ search: prev=>({grade:prev.grade,chat:id}) })}
      onNew={() => void navigate({ search: prev=>({grade:prev.grade}) })}
    />
  );

  if (!loaded) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center bg-[oklch(0.985_0.01_95)]">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  return (
    <Index
      key={windowKey}
      chatId={loaded.id}
      initialMessages={loaded.messages}
      onCreated={onCreated}
      onSaved={() => setHistoryTick((n) => n + 1)}
      historyButton={history}
    />
  );
}

function Index({
  chatId,
  initialMessages,
  onCreated,
  onSaved,
  historyButton,
}: {
  chatId?: string;
  initialMessages: UIMessage[];
  onCreated: (id: string) => void;
  onSaved: () => void;
  historyButton: React.ReactNode;
}) {
  const { t } = useI18n();
  const { lesson: lessonParam, category, grade = 10 } = Route.useSearch();
  const lesson = chatId ? undefined : lessonParam;
  const [transport] = useState(() => new DefaultChatTransport({ api: "/api/chat", fetch: tutorFetch }));
  const earlyVoiceRef = useRef<(ticket: TutorVoiceData["tutor-voice-prefix"]) => void>(() => {});
  const [streamTicket, setStreamTicket] = useState<TutorVoiceData["tutor-voice-prefix"] | null>(null);
  const { messages, setMessages, sendMessage, status, error, clearError, regenerate } = useChat<TutorMessage>({
    transport,
    messages: initialMessages as TutorMessage[],
    onData: (part) => { if (part.type === "data-tutor-voice-prefix") earlyVoiceRef.current(part.data); },
    onError: (err) => console.error("[chat]", err),
  });

  // Auto-save the conversation to the student's history after each reply.
  const savedIdRef = useRef<string | undefined>(chatId);
  const lastSavedLenRef = useRef(initialMessages.length);
  const savingRef = useRef(false);
  useEffect(() => {
    if (status !== "ready" && status !== "error") return;
    if (messages.length === 0 || messages.length === lastSavedLenRef.current) return;
    if (savingRef.current) return;
    savingRef.current = true;
    const snapshot = messages;
    const run = async () => {
      if (savedIdRef.current) {
        const { error: e } = await supabase
          .from("tutor_chats")
          .update({ messages: snapshot as unknown as NonNullable<Json>, updated_at: new Date().toISOString() })
          .eq("id", savedIdRef.current);
        if (e) throw e;
        onSaved();
      } else {
        const { data, error: e } = await supabase
          .from("tutor_chats")
          .insert({ title: makeTitle(snapshot), messages: snapshot as unknown as NonNullable<Json> })
          .select("id")
          .single();
        if (e) throw e;
        savedIdRef.current = data.id;
        onCreated(data.id);
      }
      lastSavedLenRef.current = snapshot.length;
    };
    run()
      .catch((e) => console.error("[history] save failed", e))
      .finally(() => {
        savingRef.current = false;
      });
  }, [status, messages, onCreated, onSaved]);

  // Revealed state for restored messages: show immediately.
  useEffect(() => {
    if (initialMessages.length) {
      spokenIdRef.current = initialMessages[initialMessages.length - 1]?.id ?? null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [voiceDiagnosticsOpen, setVoiceDiagnosticsOpen] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);
  const [nativeEnabled, setNativeEnabled] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [nativeAllowed, setNativeAllowed] = useState(false);
  const [nativeQuestion, setNativeQuestion] = useState("");
  const [nativeFallback, setNativeFallback] = useState("");
  const nativeLive = useTutorNativeLive(grade);
  const nativeBusy = ["connecting", "waiting", "playing"].includes(nativeLive.state.phase);
  useEffect(() => { let mounted = true; void supabase.rpc("my_access").then(({ data, error }) => { if (mounted && !error) { const access = data as { status?: string; is_admin?: boolean } | null; setNativeAllowed(access?.status === "active"); setIsAdmin(access?.status === "active" && access.is_admin === true); } }); return () => { mounted = false; }; }, []);
  const replyModeRef = useRef<"voice" | "text">("voice");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    if (status === "ready") textareaRef.current?.focus();
  }, [status]);

  const { state: playback, start: playVoice, stop: stopSpeaking, pauseOrResume, append } = useTutorVoice();
  earlyVoiceRef.current = (ticket) => {
    if (replyModeRef.current === "voice") setStreamTicket(ticket);
  };
  const questionAt = useRef<number | undefined>(undefined);
  const speaking = playback && ["playing", "buffering", "preparing", "paused", "tap"].includes(playback.phase);
  const interruptVoice = useCallback(() => {
    stopSpeaking();
    activeStream.current = null;
    spokenIdRef.current = messages.at(-1)?.id ?? null;
    setStreamTicket(null);
    questionAt.current = performance.now();
  }, [stopSpeaking, messages]);

  const sendTutorText = useCallback((text: string, mode: "voice" | "text") => {
    if (!nativeEnabled || !nativeAllowed || mode !== "voice") { void sendMessage({ text }, tutorBody(mode, grade)); return; }
    if (nativeBusy) return;
    setNativeQuestion(text);
    setNativeFallback("");
    const history = messages.slice(-8).map(m => m.role + ": " + m.parts.filter(p => p.type === "text").map(p => p.text).join("\n")).join("\n").slice(-12000);
    void nativeLive.start(text, history, result => {
      const response = [result.transcript || "Live audio response (transcription unavailable).", ...result.boards, ...(result.partial ? ["Live audio ended early. Use Standard Tutor to retry if needed."] : [])].join("\n\n");
      setMessages(previous => [...previous, { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] }, { id: crypto.randomUUID(), role: "assistant", parts: [{ type: "text", text: response }] }]);
      setNativeQuestion("");
    }, reason => {
      setNativeFallback(reason);
      setNativeQuestion("");
      void sendMessage({ text }, tutorBody("voice", grade));
    });
  }, [nativeEnabled, nativeAllowed, nativeBusy, nativeLive.start, messages, setMessages, sendMessage, grade]);
  const finalBufferRef = useRef("");
  const micUsedRef = useRef(false);
  const autoSubmitRef = useRef(false);
  const manualStopRef = useRef(false);

  const submitFromBuffer = useCallback(() => {
    const text = (textareaRef.current?.value ?? finalBufferRef.current).trim();
    if (!text) return;
    if (nativeBusy || status === "submitted" || status === "streaming") return;
    micUsedRef.current = false;
    finalBufferRef.current = "";
    if (textareaRef.current) textareaRef.current.value = "";
    replyModeRef.current = "voice";
    setVoiceMode(true);
    interruptVoice();
    sendTutorText(text, "voice");
  }, [sendTutorText, status, interruptVoice, nativeBusy]);

  const recognition = useWhisperRecognition({
    silenceMs: 2500,
    flushOnStop: true,
    onFinal: (text) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      micUsedRef.current = true;
      finalBufferRef.current = (finalBufferRef.current
        ? finalBufferRef.current + " "
        : "") + trimmed;
      if (textareaRef.current) {
        textareaRef.current.value = finalBufferRef.current;
        textareaRef.current.focus();
      }
      if (manualStopRef.current) {
        manualStopRef.current = false;
        setTimeout(() => submitFromBuffer(), 50);
      }
    },
    onInterim: (text) => {
      if (!textareaRef.current) return;
      micUsedRef.current = true;
      const base = finalBufferRef.current;
      textareaRef.current.value = base ? `${base} ${text}` : text;
    },
    onSilence: () => {
      // Silence threshold hit — auto-submit whatever the student said.
      autoSubmitRef.current = true;
      // Give the recognizer a tick to flush any pending final result.
      setTimeout(() => {
        if (!autoSubmitRef.current) return;
        autoSubmitRef.current = false;
        submitFromBuffer();
      }, 250);
    },
  });

  const toggleMic = () => {
    if (recognition.listening) {
      // Manual stop: send the question once the final transcript arrives.
      manualStopRef.current = true;
      recognition.stop();
      setTimeout(() => { manualStopRef.current = false; }, 8000);
    } else {
      if (nativeBusy || speaking || status === "submitted" || status === "streaming" || recognition.isCapturing()) return;
      // Force voice mode on so the reply plays back automatically.
      setVoiceMode(true);
      finalBufferRef.current = textareaRef.current?.value.trim() ?? "";
      recognition.start();
    }
  };


  const spokenIdRef = useRef<string | null>(null);
  const activeStream = useRef<{ message: string; ticket: string } | null>(null);
  useEffect(() => {
    if (nativeBusy || nativeQuestion || (status !== "ready" && status !== "streaming" && status !== "error")) return;
    const last = messages.at(-1);
    if (!last || last.role !== "assistant" || !voiceMode || replyModeRef.current !== "voice") return;
    const final = voiceTicket(last);
    if (final) {
      if (activeStream.current?.message === last.id) {
        if (append(last.id, final, true)) {
          activeStream.current = null;
          spokenIdRef.current = last.id;
          return;
        }
        // If the final ticket changed, never silently replay a spoken prefix.
        stopSpeaking();
        activeStream.current = null;
        spokenIdRef.current = last.id;
        return;
      }
      if (spokenIdRef.current !== last.id) {
        spokenIdRef.current = last.id;
        void playVoice(last.id, final, questionAt.current, 0, false, true);
      }
      return;
    }
    if (status !== "streaming") {
      if (activeStream.current?.message === last.id) {
        stopSpeaking();
        activeStream.current = null;
      }
      return;
    }
    if (!streamTicket || spokenIdRef.current === last.id) return;
    if (activeStream.current?.message === last.id) {
      append(last.id, streamTicket, false);
    } else {
      activeStream.current = { message: last.id, ticket: streamTicket.id };
      void playVoice(last.id, { ...streamTicket, incremental: true }, questionAt.current, 0, false, true);
    }
  }, [voiceMode, status, messages, streamTicket, playVoice, append, stopSpeaking, nativeBusy, nativeQuestion]);

  // Auto-send an explanation request when a lesson is selected from /lessons
  const autoSentRef = useRef<string | null>(null);
  useEffect(() => {
    if (!lesson) return;
    if (autoSentRef.current === lesson) return;
    if (messages.length > 0) return;
    autoSentRef.current = lesson;
    setVoiceMode(true); // auto-enable voice when arriving from a lesson
    const prompt = `Please explain the lesson "${lesson}"${category ? ` (${category})` : ""} for an English learner. Adapt to their level and explain in natural Burmese unless English practice is requested.

Please teach this as a spoken lesson — natural conversational voice, short sentences, warm Burmese explanation mixed with the key English terms. Do not use tables, diagrams, bullet points, brackets, or grammar tags. End with a short spoken practice question.`;
    replyModeRef.current = "voice";
    interruptVoice();
    void sendMessage({ text: prompt }, tutorBody("voice", grade));
  }, [lesson, category, messages.length, sendMessage, interruptVoice, grade]);

  const [photo, setPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  // Exam paper handed over from the Home Page Sayar Owl pop-up.
  useEffect(() => {
    try {
      const handoff = sessionStorage.getItem("saya-owl:tutor-photo");
      if (handoff) {
        sessionStorage.removeItem("saya-owl:tutor-photo");
        setPhoto(handoff);
      }
    } catch { /* storage unavailable */ }
  }, []);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const onPickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !file.type.startsWith("image/")) return;
    setPhotoBusy(true);
    try {
      setPhoto(await compressImageToDataUrl(file));
    } catch (err) {
      console.error("[photo]", err);
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSubmit = (message: PromptInputMessage) => {
    if (recognition.listening || recognition.isCapturing()) return;
    let text = message.text?.trim() ?? "";
    if (nativeBusy || (!text && !photo) || status === "submitted" || status === "streaming") return;
    if (!text) text = "ဒီပုံထဲက မေးခွန်းကို ရှင်းပြပေးပါဆရာ";
    clearError();
    const isVoiceInput = voiceMode || micUsedRef.current;
    replyModeRef.current = isVoiceInput ? "voice" : "text";
    micUsedRef.current = false;
    finalBufferRef.current = "";
    const files = photo ? [{ type: "file" as const, mediaType: "image/jpeg", url: photo }] : undefined;
    setPhoto(null);
    interruptVoice();
    if (files) void sendMessage({ text, files }, tutorBody(isVoiceInput ? "voice" : "text", grade));
    else sendTutorText(text, isVoiceInput ? "voice" : "text");
  };

  const handleStarter = (prompt: string) => {
    if (recognition.listening || recognition.isCapturing()) return;
    if (nativeBusy || status === "submitted" || status === "streaming") return;
    clearError();
    micUsedRef.current = false;
    replyModeRef.current = voiceMode ? "voice" : "text";
    interruptVoice();
    sendTutorText(prompt, voiceMode ? "voice" : "text");
  };


  const isLoading = nativeBusy || status === "submitted" || status === "streaming";
  const lastMessage = messages[messages.length - 1];
  const voiceUnavailable =
    voiceMode &&
    !isLoading &&
    lastMessage?.role === "assistant" &&
    (unavailableVoice(lastMessage) ||
      (playback?.id === lastMessage.id && playback.phase === "unavailable"));
  const voiceLabel = t(
    voiceUnavailable ? "tutor.voiceUnavailable" : voiceMode ? "tutor.voiceOn" : "tutor.voice",
  );
  const showThinking = status === "submitted" || (status === "streaming" && lastMessage?.role !== "assistant");
  const toggleVoiceMode = () => {
    if (voiceMode) {
      nativeLive.stop();
      setNativeQuestion("");
      stopSpeaking();
    }
    setVoiceMode(!voiceMode);
  };

  return (
    <div data-tutor-shell className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
      <header className="shrink-0 border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5 sm:px-6 sm:py-3">
          <img
            src={tutorLogo}
            alt="Sayar Owl mascot"
            width={40}
            height={40}
            className="h-10 w-10"
          />
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-semibold leading-tight">Sayar Owl</h1>
            <p className="truncate text-xs text-muted-foreground">{t("tutor.subtitle")}</p>
          </div>
          {historyButton}
          {isAdmin && nativeAllowed && <Button type="button" size="sm" variant={nativeEnabled ? "default" : "outline"} aria-pressed={nativeEnabled} disabled={nativeBusy || !!speaking || status !== "ready"} onClick={() => { setNativeEnabled(value => !value); setVoiceMode(true); }} title="Admin Live Tutor pilot">Live Tutor</Button>}
          {isAdmin && <Button type="button" variant="outline" size="sm" title="Voice Diagnostics" aria-label="Voice Diagnostics" aria-expanded={voiceDiagnosticsOpen} aria-controls="tutor-voice-diagnostics" onClick={() => setVoiceDiagnosticsOpen(value => !value)}>
            <Activity className="h-4 w-4" />
            <span className="ml-1 hidden sm:inline">Voice Diagnostics</span>
          </Button>}

        </div>
        {isAdmin && voiceDiagnosticsOpen && (
          <section id="tutor-voice-diagnostics" aria-label="Tutor voice diagnostics" className="mx-auto max-w-5xl px-4 pb-3 sm:px-6">
            <div className="rounded-xl border bg-muted/30 p-3 text-xs break-words">
              <div className="mb-2 flex items-center justify-between gap-2"><strong className="text-sm">Voice Diagnostics</strong><button type="button" className="p-1" aria-label="Close voice diagnostics" onClick={() => setVoiceDiagnosticsOpen(false)}><X className="h-4 w-4" /></button></div>
              <div className="grid gap-1 sm:grid-cols-2">
                <p>Voice mode: {voiceMode ? "On" : "Off"}</p>
                {nativeEnabled && <><p>Native Live: {nativeLive.state.phase}</p><p>Live model: {nativeLive.state.model ?? "Not reported"}</p><p>Live first audio: {nativeLive.state.firstAudioMs === undefined ? "—" : nativeLive.state.firstAudioMs + " ms"}</p><p>Live setup: {nativeLive.state.setupMs === undefined ? "—" : nativeLive.state.setupMs + " ms"}</p><p>PCM frames: {nativeLive.state.frames ?? 0}</p><p>Tool calls: {nativeLive.state.tools ?? 0}</p><p>Board events: {nativeLive.state.boards.length}</p><p>Turn ends: {nativeLive.state.turnEnds ?? 0}</p><p className="sm:col-span-2">Live retry: {nativeLive.state.retry ?? "—"}</p><p className="sm:col-span-2">Live result: {nativeFallback || nativeLive.state.error || "—"}</p></>}
                <p>Playback: {playback?.phase ?? "Idle"}</p>
                <p>Active / last played model: {playback?.diagnostic?.model ?? "Not reported yet"}</p>
                <p>Audio chunk: {playback ? Math.min(playback.chunk + 1, playback.total) + " / " + playback.total : "—"}</p>
                <p>Cache: {playback?.diagnostic?.cache ?? "—"}</p>
                <p>Server processing: {playback?.diagnostic?.ms === undefined ? "—" : playback.diagnostic.ms + " ms"}</p>
                <p>First audio latency: {playback?.firstAudioMs === undefined ? "—" : playback.firstAudioMs + " ms"}</p>
                <p>API status: {playback?.requestStatus ?? "No audio request yet"}</p>
                <p className="sm:col-span-2">Provider result: {playback?.diagnostic?.reason ?? "No provider details received"}</p>
                {playback?.requestError && <p className="sm:col-span-2">Request result: {playback.requestError}</p>}
              </div>
              <p className="mt-2 text-muted-foreground">Ask a new question with Voice on to capture a fresh result. Cached clips may not have provider metadata.</p>
            </div>
          </section>
        )}
      </header>

      <main className="flex min-h-0 w-full flex-1 flex-col">
        <Conversation aria-label={t("tutor.conversation")} className="min-h-0 overscroll-y-contain" resize="instant">
          <ConversationContent
            className="mx-auto w-full max-w-5xl gap-4 px-4 pt-4 pb-12 sm:px-6 sm:pt-6"
            scrollClassName="min-h-0 scroll-pb-12 max-sm:[scrollbar-width:thin]"
          >
            {messages.length === 0 && !nativeQuestion ? (
              <ConversationEmptyState
                icon={
                  <img
                    src={tutorLogo}
                    alt=""
                    width={96}
                    height={96}
                    className="h-24 w-24"
                  />
                }
                title={t("tutor.greet.title")}
                description={t("tutor.greet.desc")}
              >
                <div className="mt-6 grid w-full gap-2 sm:grid-cols-3">
                  {STARTERS.map((s) => (
                    <button
                      key={s.titleKey}
                      onClick={() => handleStarter(s.prompt)}
                      className="group flex flex-col items-start gap-2 rounded-xl border border-border bg-card p-3 text-left transition hover:border-foreground/30 hover:shadow-sm"
                    >
                      <s.icon className="h-4 w-4 text-muted-foreground group-hover:text-foreground" />
                      <span className="text-sm font-medium">{t(s.titleKey)}</span>
                      <span className="line-clamp-2 text-xs text-muted-foreground">
                        {s.prompt}
                      </span>
                    </button>
                  ))}
                </div>
              </ConversationEmptyState>
            ) : (
              <div className="min-w-0 space-y-5 sm:space-y-6">
                {messages.map((m: UIMessage) => {
                  const raw = m.parts
                    .map((p) => (p.type === "text" ? p.text : ""))
                    .join("");
                  const reply = parseTutorReply(raw);
                  const ticket = voiceTicket(m, reply);
                  const earlyTicket = activeStream.current?.message === m.id ? streamTicket : null;
                  const current = playback?.id === m.id ? playback : null;
                  const streamingVoice = m.role === "assistant" && m.id === lastMessage?.id && status === "streaming" && !nativeBusy && !nativeQuestion &&
                    voiceMode && replyModeRef.current === "voice";
                  const voiceStatus = unavailableVoice(m);
                  const fallback =
                    voiceStatus ||
                    (m.id === lastMessage?.id && !nativeBusy && !nativeQuestion &&
                      voiceMode &&
                      replyModeRef.current === "voice" &&
                      reply.tagged &&
                      !streamingVoice &&
                      !ticket);
                  const showBoards = reply.tagged && (streamingVoice || !!storedVoiceTicket(m)) &&
                    current?.phase !== "unavailable" && current?.phase !== "stopped";
                  const lastBoard =
                    current?.scene ??
                    (m.id !== lastMessage?.id || nativeBusy || nativeQuestion || !voiceMode || !streamingVoice ? reply.scenes.length - 1 : 0);
                  const examples = current
                    ? ((ticket ?? earlyTicket)?.chunks[current.chunk]?.examples ??
                      (/<ui_display\s*>/i.test(raw)
                        ? tutorChunkExamples(reply.scenes[current.scene]?.oral ?? "")
                        : undefined))
                    : undefined;

                  return (
                    <Message
                      from={m.role}
                      key={m.id}
                      className={m.role === "assistant" ? "max-w-full" : "max-w-[88%] sm:max-w-[78%]"}
                    >
                      {m.role === "user" ? (
                        <MessageContent className="rounded-2xl break-words">
                          {m.parts.map((p, i) =>
                            p.type === "file" && p.mediaType?.startsWith("image/") ? (
                              <img key={i} src={p.url} alt="Uploaded question" className="mb-2 max-h-64 w-auto rounded-lg object-contain" />
                            ) : null,
                          )}
                          {raw}
                        </MessageContent>
                      ) : (
                        <MessageContent className="w-full gap-3 bg-transparent p-0">
                          {showBoards ? (
                            <TutorTeachingBoard
                              scenes={reply.scenes}
                              visibleThrough={lastBoard}
                              activeScene={
                                current && ["playing", "paused", "buffering"].includes(current.phase)
                                  ? current.scene
                                  : undefined
                              }
                              playing={current?.phase === "playing"}
                              examples={examples}
                            />
                          ) : (
                            <div className="max-w-[78ch] leading-relaxed">
                              <MessageResponse>{reply.text}</MessageResponse>
                            </div>
                          )}

                          {showBoards && !streamingVoice && (
                            <details className="rounded-xl border bg-card/80 px-3 py-2 text-sm [&[open]>summary]:mb-3">
                              <summary className="w-fit cursor-pointer font-medium text-primary">စာဖြင့် ပြန်ကြည့်မည်</summary>
                              <div className="max-w-[78ch]"><MessageResponse>{reply.text}</MessageResponse></div>
                            </details>
                          )}
                          {(current || streamingVoice || ticket || fallback) && (
                            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/80 bg-muted/35 px-3 py-2 text-xs">
                              <span role="status" className="inline-flex items-center gap-2 text-muted-foreground empty:hidden">
                                {(streamingVoice || current?.phase === "preparing" || current?.phase === "buffering") && (
                                  <Loader2 aria-hidden="true" className="size-3.5 shrink-0 text-primary motion-safe:animate-spin" />
                                )}
                                {current?.phase === "preparing" || (streamingVoice && !current) ? "ဆရာ့အသံ ပြင်ဆင်နေပါတယ်…" :
                                  current?.phase === "buffering" ? "နောက်အပိုင်း ပြင်ဆင်နေပါတယ်…" :
                                  current?.phase === "playing" ? "ဆရာ ရှင်းပြနေပါတယ်…" :
                                  current?.phase === "paused" ? "ခဏရပ်ထားပါတယ်" :
                                  current?.phase === "complete" ? "ရှင်းပြပြီးပါပြီ" :
                                  voiceStatus?.reason ? t(`tutor.voiceStatus.${voiceStatus.reason}`) :
                                  current?.phase === "unavailable" || (!streamingVoice && !ticket) ? "အသံမရသေးပါ။ ရှင်းလင်းချက်ကို ဖတ်နိုင်ပါတယ်။" : ""}
                              </span>
                              {isAdmin && current?.diagnostic && (
                                <details className="basis-full text-muted-foreground">
                                  <summary className="cursor-pointer">Voice usage details · {current.diagnostic.model}</summary>
                                  <div className="mt-1 space-y-0.5 break-words">
                                    <p>Active voice model (current / last clip): {current.diagnostic.model}</p>
                                    <p>Requested model: {current.diagnostic.reason.includes("admin") && current.diagnostic.model === "voxcpm2" ? "VoxCPM2" : current.diagnostic.reason.includes("gemini-") || current.diagnostic.model.startsWith("gemini") ? "Gemini 4 Live" : "Not reported"}</p>
                                    <p>Cache: {current.diagnostic.cache}</p>
                                    <p>Server generation / processing: {current.diagnostic.ms === undefined ? "—" : current.diagnostic.ms + " ms"}</p>
                                    <p>First audio latency: {current.firstAudioMs === undefined ? "—" : current.firstAudioMs + " ms"}</p>
                                    <p>Provider result: {current.diagnostic.reason}</p>
                                  </div>
                                </details>
                              )}
                              {current && ["playing", "buffering", "paused", "tap"].includes(current.phase) && (
                                <Button type="button" variant="outline" size="sm" onClick={pauseOrResume}>
                                  {current.phase === "tap" ? "နားထောင်မည်" : current.phase === "paused" ? "ဆက်နားထောင်မည်" : "ခဏရပ်မည်"}
                                </Button>
                              )}
                              {current && speaking && (
                                <Button type="button" variant="outline" size="sm" onClick={() => stopSpeaking()}>
                                  အသံရပ်မည်
                                </Button>
                              )}
                              {ticket && (!current || !speaking) && (
                                <Button type="button" variant="outline" size="sm" onClick={() => void playVoice(m.id, ticket, undefined, current?.phase === "unavailable" ? current.chunk : 0, false, true)}>
                                  {current?.phase === "unavailable" ? "ရပ်သွားသည့်နေရာမှ ဆက်နားထောင်မည်" : "ပြန်နားထောင်မည်"}
                                </Button>
                              )}
                            </div>
                          )}
                        </MessageContent>
                      )}
                    </Message>
                  );
                })}
                {error && (
                  <div
                    role="alert"
                    className="mx-auto max-w-xl rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"
                  >
                    <p className="font-medium">{t("tutor.error.title")}</p>
                    <p className="mt-1 text-muted-foreground">
                      {error.message.includes("Missing LOVABLE_API_KEY")
                        ? t("tutor.error.gatewayKey")
                        : error.message.includes("မေးခွင့်") || error.message.includes("Login")
                          ? error.message
                          : t("tutor.error.generic")}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-3"
                      onClick={() => {
                        clearError();
                        interruptVoice();
                        void regenerate(tutorBody(replyModeRef.current, grade));
                      }}
                    >
                      {t("tutor.error.retry")}
                    </Button>
                  </div>
                )}
                {showThinking && (
                  <Message from="assistant">
                    <MessageContent className="bg-transparent px-0 py-0">
                      <Shimmer>{t("tutor.thinking")}</Shimmer>
                    </MessageContent>
                  </Message>
                )}
              </div>
            )}
            {nativeQuestion && <section className="grid min-w-0 gap-3 pb-4"><div className="self-end rounded-xl bg-muted p-3 text-sm">{nativeQuestion}</div><TutorTeachingBoard scenes={nativeLive.state.boards.map(board => ({ oral: "", board }))} visibleThrough={nativeLive.state.boards.length - 1} activeScene={nativeLive.state.boards.length - 1} playing={nativeLive.state.phase === "playing"} /><div role="status" className="text-sm text-muted-foreground">{isAdmin ? "Gemini 4 Live · " + nativeLive.state.phase : nativeLive.state.phase === "playing" ? "ဆရာ ရှင်းပြနေပါတယ်…" : "ဆရာ အဖြေပြင်ဆင်နေပါတယ်…"}</div>{isAdmin && nativeLive.state.transcript && <details><summary>Live transcript</summary><p className="whitespace-pre-wrap">{nativeLive.state.transcript}</p></details>}<Button type="button" variant="outline" size="sm" onClick={() => { nativeLive.stop(); setNativeQuestion(""); }}>Stop Live</Button></section>}
          </ConversationContent>
          <ConversationScrollButton aria-label={t("tutor.jumpToLatest")} />
        </Conversation>

        <div data-tutor-composer className="shrink-0 border-t bg-card pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
          <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
            <div className="mb-1.5"><TutorQuotaBar /></div>
            {photo && (
              <div className="mb-2 flex items-center gap-2">
                <div className="relative">
                  <img src={photo} alt="Photo to send" className="h-20 w-auto rounded-lg border border-border object-contain" />
                  <button
                    type="button"
                    onClick={() => setPhoto(null)}
                    aria-label="Remove photo"
                    className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-foreground text-background"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <span className="text-xs text-muted-foreground">မေးခွန်း တွဲရေးပြီး ပို့နိုင်ပါတယ်</span>
              </div>
            )}
            <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={onPickPhoto} />
            <PromptInput onSubmit={handleSubmit}>
              <PromptInputTextarea
                ref={textareaRef}
                placeholder={t("tutor.placeholder")}
                autoFocus
                className="min-h-12 max-h-[24dvh]"
                aria-label={t("tutor.placeholder")}
              />
              <PromptInputFooter className="justify-between">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    onClick={() => photoInputRef.current?.click()}
                    disabled={photoBusy || isLoading}
                    title="Add a photo of your question"
                    aria-label="Add photo"
                  >
                    {photoBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                  </Button>
                  {recognition.supported && (
                    <Button
                      type="button"
                      variant={recognition.listening ? "default" : "outline"}
                      size="icon-sm"
                      onClick={toggleMic}
                      disabled={!recognition.listening && (isLoading || !!speaking)}
                      aria-pressed={recognition.listening}
                      title={recognition.listening ? "Stop listening" : "Speak your question"}
                      className={recognition.listening ? "animate-pulse" : ""}
                    >
                      {recognition.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    </Button>
                  )}
                  {recognition.listening && (
                    <span className="text-xs text-muted-foreground">
                      {t("tutor.listening")}
                    </span>
                  )}
                  <Button
                    type="button"
                    variant={voiceMode && !voiceUnavailable ? "default" : "outline"}
                    size="sm"
                    onClick={toggleVoiceMode}
                    aria-pressed={voiceMode}
                    title={voiceLabel}
                  >
                    {voiceMode && !voiceUnavailable ? (
                      <Volume2 className="h-4 w-4" />
                    ) : (
                      <VolumeX className="h-4 w-4" />
                    )}
                    <span className="ml-1 hidden sm:inline">{voiceLabel}</span>
                  </Button>
                  {speaking && (
                    <Button type="button" variant="ghost" size="icon-sm" onClick={() => stopSpeaking()} title="Stop speaking" aria-label="Stop speaking">
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <PromptInputSubmit status={status} disabled={isLoading} />
              </PromptInputFooter>
            </PromptInput>
            <p className="mt-2 text-center text-[11px] text-muted-foreground">
              {t("tutor.footer")}
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
