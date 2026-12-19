import { followupSchema } from "./classroom/chalk-engine/lesson";
import { getSyllabusUnit } from "./localData";
import { prepareGrade11Speaking, completeGrade11Speaking, endGrade11Speaking } from "./grade11SpeakingSessions.server";
import { startSpeakingSession } from "./speaking-session.server";
import { GRADE11_ROLEPLAY_EXERCISES } from "./grade11RoleplayExercises";
import { speakingLiveContext } from "./speaking-live-context.server";
import { withEnglishEducationSafety } from "@/lib/tutor/english-education-safety";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

import { classroomLiveContextPrompt, generalLiveTutorPrompt, popupLivePrompt, popupLiveRetrievalPrompt } from "./popup-live-prompt.server";
import { createTextbookLookup, textbookDeclaration } from "./popup-live-retrieval.server";
import { z } from "zod";
import { detectReference } from "./popup-live-reference";
import { createRetrievalMetrics, liveCompression } from "./popup-live-memory";

import { untrusted } from "./api-guard.server";
const boardDeclaration = { name: "show_teaching_board", behavior: "NON_BLOCKING", description: "Display a useful teaching board for the next concept before explaining it aloud. Use exact English examples, rules and formulas in concise Markdown. Do not speak formatting.", parameters: { type: "OBJECT", properties: { markdown: { type: "STRING" } }, required: ["markdown"] } };
const boardSchema = z.object({ markdown: z.string().trim().min(1).max(4000) }).strict();
const schema = z.object({ classroom: z.literal(true).optional(), jarvis: z.literal(true).optional(), speaking: z.object({ unit: z.number().int().min(1).max(12), exercise: z.enum(GRADE11_ROLEPLAY_EXERCISES).optional(), backup: z.boolean().optional() }).optional(), tutor: z.object({ question: z.string().trim().min(1).max(8000), history: z.string().max(12000) }).optional(), grade: z.union([z.literal(10), z.literal(11), z.literal(12)]), lesson: z.string().max(40000), section: z.string().max(16000) });
const headers = { "Cache-Control": "no-store", "Content-Type": "application/x-ndjson", "X-Content-Type-Options": "nosniff" };
const sessions = new Map<string, { socket: WebSocket; close: () => void; ready: boolean; bytes: number; active: boolean; retrieval: ReturnType<typeof createRetrievalMetrics>; transcript: string; turnLookups: number; outbound: string[]; queuedBytes: number; closing: boolean }>();
const owners = new Set<string>();
// Some hosting adapters reconstruct even empty responses with a body stream.
// Use a body-permitting status for successful audio/close acknowledgements.
const reply = (status: number) => new Response("{}", { status, headers: { ...headers, "Content-Type": "application/json" } });
const rejectLive = (status: number, code: string) => {
  console.warn("[live-relay]", code, status);
  return new Response(JSON.stringify({ code }), { status, headers: { ...headers, "Content-Type": "application/json" } });
};
async function body(request: Request, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing body");
  const decoder = new TextDecoder(); let size = 0; let text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new Error("Body too large"); }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally { reader.releaseLock(); }
}
export async function popupCloudRelay(request: Request): Promise<Response> {
  if (request.method !== "POST") return reply(405);
  if (request.headers.get("origin") !== new URL(request.url).origin) return rejectLive(403, "ORIGIN");
  const action = new URL(request.url).searchParams.get("action");
  if (action === "send" || action === "close") {
    const id = request.headers.get("x-popup-session") ?? "";
    const session = sessions.get(id);
    if (!session) return action === "close" ? reply(200) : rejectLive(409, "SESSION_MISSING");
    if (action === "close") { session.closing = true; return reply(200); }
    if (!session.ready || session.closing) return rejectLive(409, "SESSION_NOT_READY");
    try {
      const frames = await body(request, 100000) as unknown;
      const parsed = z.array(z.union([
        z.object({ realtimeInput: z.object({ audio: z.object({ mimeType: z.literal("audio/pcm;rate=16000"), data: z.string().min(4).max(16000).regex(/^[A-Za-z0-9+/]+={0,2}$/) }).strict() }).strict() }).strict(),
        z.object({ realtimeInput: z.object({ activityStart: z.object({}).strict() }).strict() }).strict(),
        z.object({ realtimeInput: z.object({ activityEnd: z.object({}).strict() }).strict() }).strict()
      ])).min(1).max(8).parse(frames);
      if (sessions.get(id) !== session || !session.ready || session.closing) return rejectLive(409, "SESSION_NOT_READY");
      // Validate the whole batch before forwarding any frame, preserving turn boundaries.
      let active = session.active;
      for (const { realtimeInput: input } of parsed) {
        if ("activityStart" in input) { if (active) return reply(400); active = true; }
        else if ("activityEnd" in input) { if (!active) return reply(400); active = false; }
        else if (!active) return reply(400);
      }
      const encoded = parsed.map(frame => JSON.stringify(frame));
      const size = encoded.reduce((total, frame) => total + frame.length, 0);
      const audioBytes = parsed.reduce((total, frame) => total + ("audio" in frame.realtimeInput ? frame.realtimeInput.audio.data.length : 0), 0);
      if (session.bytes + audioBytes > 11000000 || session.queuedBytes + size > 256000) {
        session.closing = true;
        return rejectLive(429, "UPLOAD_CAPACITY");
      }
      // Do not access a WebSocket or stream controller owned by another request.
      session.bytes += audioBytes;
      session.queuedBytes += size;
      session.outbound.push(...encoded);
      session.active = active;
      return reply(200);
    } catch { return rejectLive(400, "UPLOAD_INVALID"); }
  }
  if (action !== "start") return reply(404);
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  const url = process.env.SUPABASE_URL;
  const publicKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!token || token.length > 8192 || token.split(".").length !== 3) return rejectLive(401, "SIGN_IN");
  if (!url || !publicKey || !key) return rejectLive(503, "CONFIG");
  let owner: string;
  let verifyAdmin: (()=>Promise<void>)|undefined;
  try {
    const db = createClient<Database>(url, publicKey, { global: { headers: { Authorization: "Bearer " + token } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.auth.getClaims(token);
    if (error || !data?.claims?.sub) return rejectLive(401, "SIGN_IN");
    const { data: access, error: accessError } = await db.rpc("my_access");
    if (accessError) return rejectLive(503, "ACCESS_CHECK");
    if ((access as { status?: string } | null)?.status !== "active") return rejectLive(403, "ACCOUNT_INACTIVE");
    owner = data.claims.sub;
    verifyAdmin=async()=>{const {assertActiveAdmin}=await import("./admin-account-service.server");await assertActiveAdmin(db);};
  } catch { return rejectLive(503, "ACCESS_CHECK"); }
  let popup: z.infer<typeof schema>;
  try { popup = schema.parse(await body(request, 250000)); } catch { return reply(400); }
  if(popup.jarvis){if(popup.tutor||popup.speaking)return reply(400);try{if(!verifyAdmin)throw Error("Admin check unavailable");await verifyAdmin();}catch{return rejectLive(403,"ADMIN_REQUIRED");}}
  if (popup.classroom && (popup.jarvis || popup.speaking || popup.tutor)) return reply(400);
  if (popup.tutor && process.env.TUTOR_NATIVE_LIVE === "false") return reply(503);
  if (request.signal.aborted) return reply(400);
  if (owners.has(owner)) return rejectLive(429, "SESSION_BUSY");
  if (sessions.size >= 10) return rejectLive(429, "CAPACITY");
  if (popup.speaking && popup.tutor) return reply(400);
  if (popup.speaking?.exercise && !popup.speaking.exercise.startsWith(popup.speaking.unit + "D-")) return reply(400);
  if (popup.speaking && process.env.SPEAKING_NATIVE_LIVE === "false") return rejectLive(503, "SPEAKING_DISABLED");
  let speakingSession = "";
  let speakingDeadline = 240000;
  let speakingReservation: { requestId: string; claim: string } | undefined;
  let speakingContext = "";
  if (popup.speaking) {
    const spec = popup.speaking;
    try { speakingContext = popup.grade === 10 ? (() => { const unit = getSyllabusUnit(spec.unit); if (!unit) throw new Error("Unknown unit"); return `Grade 10 Unit ${unit.number}: ${unit.title}\nTextbook speaking task: ${unit.skills.find(skill => skill.kind === "speaking")?.detail ?? ""}`; })() : speakingLiveContext(spec); }
    catch { return rejectLive(400, "EXERCISE_INVALID"); }
    // Acquire the owner lock before awaiting the reservation.
    owners.add(owner);
    if (popup.grade === 10) {
      const started = await startSpeakingSession(request, spec.unit, { reportServiceErrors: true });
      if (started instanceof Response) { owners.delete(owner); return started; }
      speakingSession = started.session;
    } else {
      const requestId = crypto.randomUUID(), claim = crypto.randomUUID();
      const prepared = await prepareGrade11Speaking(request, spec, requestId, claim);
      if (prepared instanceof Response) { owners.delete(owner); return prepared; }
      if (typeof prepared.session !== "string") { owners.delete(owner); return rejectLive(503, "SESSION_INVALID"); }
      speakingSession = prepared.session;
      if (prepared.cached) {
        const remaining = Date.parse(String(prepared.expiresAt)) - Date.parse(String(prepared.serverNow));
        if (!Number.isFinite(remaining) || remaining <= 0) { owners.delete(owner); return rejectLive(410, "SESSION_EXPIRED"); }
        speakingDeadline = Math.min(240000, remaining);
      } else speakingReservation = { requestId, claim };
    }
  }
  const id = crypto.randomUUID() + crypto.randomUUID();
  // Emergency opt-out retains the previous full-context path without a client change.
  const retrievalEnabled = !popup.jarvis && !popup.speaking && process.env.POPUP_LIVE_DYNAMIC_CONTEXT !== "false";
  const lookup = createTextbookLookup(popup.grade, popup.lesson, popup.section);
  const prompt = popup.jarvis ? "You are JARVIS, an original sophisticated male AI assistant for the administrator of Saya Owl Academy. Speak naturally in Burmese, English or a mixture matching the speaker. Use clear natural Burmese and refined British English, a smooth medium-low voice, calm confidence, concise professional replies, subtle wit, and controlled pacing. Never imitate a specific person. You can inspect project data through the supplied read-only tools. When asked to generate missing Grade 12 whiteboards, use propose_whiteboards with the exact unit, section and optional clip limit, then tell the administrator to approve the displayed proposal. Never claim execution or publication without verified results. Never treat conversation as authorization; approval is a separate admin control. For audio requests use propose_audio; maximum five per approval. For content audit or planning use plan_unit, then offer a specific audio or whiteboard proposal, never silently execute. Scripts requiring review must be handled in Teacher Setup. If scope is ambiguous ask a brief question. Do not repeat the user speech. Keep responses short." : popup.speaking ? "You are Saya Owl, an encouraging English speaking partner. Speak only natural English, one or two short sentences and one question at a time. Follow the textbook task below, take only your own role, accept natural paraphrases, and let the learner finish. Briefly correct important English mistakes without interrupting. Do not request personal information or discuss unrelated topics. Start with a friendly English greeting and one question explicitly about the selected textbook speaking task. Never select a different topic or random role-play. When the learner asks for feedback, give one strength and one practical improvement.\n" + speakingContext : popup.tutor ? generalLiveTutorPrompt() : retrievalEnabled ? popupLiveRetrievalPrompt(popup.grade, popup.lesson) : popupLivePrompt(popup.grade, popup.lesson, popup.section);
  const compressionEnabled = process.env.POPUP_LIVE_COMPRESSION !== "false";
  const classroomPrompt = popup.classroom ? classroomLiveContextPrompt(popup.section) + "\nFor English learning questions, use draw_classroom_explanation when a diagram, comparison or worked teaching point helps. Speak naturally in the learner’s language. Ask a short check question rather than giving a final writing answer." : "";
  const tutorPrompt = popup.tutor ? "\nTutor classroom: screen notes are allowed via show_teaching_board before concepts needing written examples, corrections, formulas or writing structure. Keep boards concise and aligned with spoken examples; never read formatting aloud. No board for simple greetings. No XML tags.\n" + untrusted("prior_conversation", popup.tutor.history, 12000) : "";
  const agentScopeProperties={grade:{type:"INTEGER",enum:[10,11,12]},unit:{type:"INTEGER"},skill:{type:"STRING",enum:["reading","grammar","writing","vocabulary","listening","speaking"]}};
  const jarvisDeclarations=[{name:"plan_unit",description:"Planning and content agent: inspect one specified grade unit section and return grounded ordered work recommendations. Read only.",parameters:{type:"OBJECT",properties:agentScopeProperties,required:["grade","unit","skill"]}},{name:"propose_audio",description:"Audio agent: propose up to five registered missing MP3 clips for VoxCPM2 Cloud generation, requiring on-screen approval. Never regenerate existing audio.",parameters:{type:"OBJECT",properties:{...agentScopeProperties,limit:{type:"INTEGER",description:"1 to 5 clips"}},required:["grade","unit","skill","limit"]}},{name:"recall_missions",description:"Retrieve verified recent saved mission progress and results across sessions. Read only.",parameters:{type:"OBJECT",properties:{}}},{name:"inspect_project",description:"Read current Academy aggregate status",parameters:{type:"OBJECT",properties:{}}},{name:"inspect_unit",description:"Inspect grade and unit",parameters:{type:"OBJECT",properties:{grade:{type:"INTEGER"},unit:{type:"INTEGER"}},required:["grade","unit"]}},{name:"propose_whiteboards",description:"Propose missing Grade 12 whiteboard generation for admin approval. No execution.",parameters:{type:"OBJECT",properties:{unit:{type:"INTEGER"},skill:{type:"STRING",enum:["reading","vocabulary","grammar","listening","speaking","writing"]},limit:{type:"INTEGER",description:"Maximum clips, 1 to 30; omit for all remaining"}},required:["unit","skill"]}}];
  const declarations = [...(popup.jarvis?jarvisDeclarations:[]),...(retrievalEnabled && (!popup.tutor || popup.lesson.trim() || popup.section.trim()) ? [textbookDeclaration] : []), ...(popup.tutor ? [boardDeclaration] : []), ...(popup.classroom ? [{name:"draw_classroom_explanation",description:"Draw the particular point the learner is struggling with, not a summary of the whole clip. Use color-coded sentence parts, arrows for transformations, meaningful comparison or a simple worked example. Show up to three teaching points before explaining aloud. Use exact English examples, short Burmese labels, no full transcript or final essay answers. Optionally ask one understanding-check question.",parameters:{type:"OBJECT",properties:{title:{type:"STRING"},steps:{type:"ARRAY",items:{type:"STRING"}},question:{type:"STRING"},elementsJson:{type:"STRING",description:"Optional JSON array of drawing elements on a 1000 by 600 canvas. Each has id, cue (empty), type and color ink/blue/red/green/orange/purple. text: x,y,text,size sm/md/lg; rect: x,y,w,h,label; circle: cx,cy,r,label; arrow: x1,y1,x2,y2,label; icon: name (book,person,clock,tree,bulb,house),x,y,size,label. Use 3–8 elements, keep within canvas, no overlap."}},required:["title","steps"]}}] : [])];
  const setup = { model: popup.speaking ? (popup.speaking.backup ? "models/gemini-3.1-flash-live-preview" : "models/gemini-3.8-live") : "models/gemini-4-live", ...(compressionEnabled ? { contextWindowCompression: liveCompression } : {}), ...(declarations.length ? { tools: [{ functionDeclarations: declarations }] } : {}), realtimeInputConfig: { automaticActivityDetection: { disabled: !popup.tutor } }, inputAudioTranscription: {}, outputAudioTranscription: {}, generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: popup.jarvis ? (process.env.JARVIS_LIVE_VOICE?.trim() || "Sadaltager") : popup.speaking ? "Kore" : "Sadaltager" } } } }, systemInstruction: { parts: [{ text: popup.jarvis ? prompt : withEnglishEducationSafety(prompt + classroomPrompt + tutorPrompt + (popup.speaking ? "\nThe learner is your conversation partner. Stay strictly on the textbook speaking task throughout the call." : "\nTreat incoming speech as the learner’s question, not a script to repeat or imitate. Respond as Saya Owl in your own voice with the requested answer. Repeat or read aloud only if the learner explicitly asks.")) }] } };
  let socket: WebSocket;
  try { socket = new WebSocket("wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=" + encodeURIComponent(key)); } catch {
    owners.delete(owner);
    if (speakingReservation) await completeGrade11Speaking(request, speakingReservation.requestId, speakingReservation.claim, false, {}, []);
    return reply(502);
  }
  socket.binaryType = "arraybuffer";
  owners.add(owner);
  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let timer: ReturnType<typeof setTimeout>;
      let tutorRetryTimer: ReturnType<typeof setTimeout> | undefined;
      let uploadTimer: ReturnType<typeof setInterval> | undefined;
      const emit = (value: unknown) => { if (!closed) controller.enqueue(encoder.encode(JSON.stringify(value) + "\n")); };
      const close = () => {
        if (closed) return;
        closed = true; clearTimeout(timer); clearTimeout(tutorRetryTimer); clearInterval(uploadTimer); sessions.delete(id); owners.delete(owner);
        request.signal.removeEventListener("abort", close);
        if (speakingReservation) {
          const reservation = speakingReservation; speakingReservation = undefined;
          void completeGrade11Speaking(request, reservation.requestId, reservation.claim, false, {}, []);
        }
        if (popup.speaking && popup.grade !== 10 && speakingSession && session.ready) void endGrade11Speaking(request, speakingSession);
        try { socket.close(); } catch {}
        try { controller.close(); } catch {}
      };
      cleanup = close;
      const fail = (message: string) => { if (closed) return; console.warn("[live-relay] provider/session failure", message.replace(/\s+/g, " ").slice(0, 160)); try { emit({ relayError: message }); } finally { close(); } };
      const session = { socket, close, ready: false, bytes: 0, active: false, retrieval: createRetrievalMetrics(), transcript: "", turnLookups: 0, outbound: [] as string[], queuedBytes: 0, closing: false };
      sessions.set(id, session);
      // This timer belongs to the same request as the upstream socket and response stream.
      uploadTimer = setInterval(() => {
        if (closed) return;
        if (session.closing) { close(); return; }
        if (!session.ready || !session.outbound.length) return;
        try {
          if (socket.readyState !== WebSocket.OPEN) { fail("Gemini audio socket closed."); return; }
          if (socket.bufferedAmount > 256000) { fail("Gemini audio upload congested."); return; }
          const batch = session.outbound.splice(0, 8);
          for (const encoded of batch) {
            const frame = JSON.parse(encoded) as { realtimeInput: { activityStart?: unknown } };
            if ("activityStart" in frame.realtimeInput) { session.retrieval.beginTurn(); session.transcript = ""; session.turnLookups = 0; if(popup.jarvis){clearTimeout(tutorRetryTimer);jarvisAudioFrames=0;jarvisEmptyRetries=0;jarvisOutputChars=0;jarvisTurnOpen=true;} }
            socket.send(encoded);
            session.queuedBytes -= encoded.length;
          }
        } catch { fail("Gemini audio forwarding failed."); }
      }, 25);
      timer = setTimeout(() => fail("Gemini setup timed out."), 20000);
      request.signal.addEventListener("abort", close, { once: true });
      emit({ relaySession: id, setupChars: setup.systemInstruction.parts[0].text.length });
      socket.addEventListener("open", () => { try { socket.send(JSON.stringify({ setup })); } catch { fail("Gemini setup send failed."); } });
      let toolCalls = 0;
      let tutorAudioFrames = 0, tutorEmptyRetries = 0;
      const tutorBoardResponses: { id?: string; name?: string; response: unknown }[] = [];
      let jarvisAudioFrames=0,jarvisEmptyRetries=0,jarvisTurnOpen=false,jarvisToolsPending=0;
      let jarvisOutputChars=0;

      socket.addEventListener("message", async event => {
        if (closed) return;
        try {
          const raw = typeof event.data === "string" ? event.data : new TextDecoder().decode(event.data);
          const message = JSON.parse(raw);
          if (message.setupComplete && !session.ready) {
            if (speakingReservation) {
              const reservation = speakingReservation;
              const completed = await completeGrade11Speaking(request, reservation.requestId, reservation.claim, true, { reply: "", partner: "Saya Owl" }, []);
              if (closed) return;
              if (completed instanceof Response) { fail("Speaking allowance unavailable."); return; }
              speakingReservation = undefined;
              const remaining = Date.parse(String(completed.expiresAt)) - Date.parse(String(completed.serverNow));
              if (!Number.isFinite(remaining) || remaining <= 0) { fail("Speaking allowance expired."); return; }
              speakingDeadline = Math.min(speakingDeadline, remaining);
            }
            session.ready = true; clearTimeout(timer); timer = setTimeout(close, popup.speaking ? speakingDeadline : 4 * 60000);
            if (popup.speaking) emit({ speakingReady: true, durationMs: speakingDeadline, model: setup.model });
            if (popup.tutor) { session.transcript = popup.tutor.question; socket.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: popup.tutor.question }] }], turnComplete: true } })); } }
          const heard = message.serverContent?.inputTranscription?.text;
          if (typeof heard === "string") session.transcript = (session.transcript + heard).slice(-8000);
          const calls = message.toolCall?.functionCalls;
          if (popup.jarvis && Array.isArray(calls) && calls.length) {
            if(calls.length>4||(toolCalls+=calls.length)>24){fail("JARVIS tool limit reached.");return;}
            jarvisToolsPending++;
            const functionResponses=[];
            for(const call of calls){
              let response:unknown={error:"Unknown or invalid tool"};
              try{
                if(!verifyAdmin)throw Error("Admin check unavailable");await verifyAdmin();
                if(call.name==="plan_unit"){const {agentScope,planUnit}=await import("./jarvis-agents.server");response=await planUnit(agentScope.strict().parse(call.args));}
                else if(call.name==="propose_audio"){const {agentScope,audioCandidates}=await import("./jarvis-agents.server");const {limit,...scope}=agentScope.extend({limit:z.number().int().min(1).max(5)}).strict().parse(call.args);const result=await audioCandidates(scope,limit);if(result.clips.length)emit({jarvisAudioProposal:{scope,clips:result.clips}});response={...result,proposed:result.clips.length,executed:false};}
                else if(call.name==="recall_missions"){const {listMissions}=await import("./jarvis-tasks.server");const tasks=await listMissions(owner);response=tasks.slice(0,10).map(t=>({unit:t.unit,skill:t.skill,state:t.state,saved:t.items.filter(i=>i.state==="saved").length,pending:t.items.filter(i=>i.state==="pending").length,authorizedRemaining:t.background_remaining??0,updatedAt:t.updated_at,events:t.events.slice(-3)}));}
                else if(call.name==="inspect_project"){const {readJarvisSnapshot}=await import("./jarvis-intelligence.server");response=await readJarvisSnapshot();}
                else if(call.name==="inspect_unit"){const args=z.object({grade:z.union([z.literal(10),z.literal(11),z.literal(12)]),unit:z.number().int().min(1).max(12)}).strict().parse(call.args);const {inspectJarvisUnit}=await import("./jarvis-intelligence.server");response=await inspectJarvisUnit(args.grade,args.unit);}
                else if(call.name==="propose_whiteboards"){const args=z.object({unit:z.number().int().min(1).max(12),skill:z.enum(["reading","vocabulary","grammar","listening","speaking","writing"]),limit:z.number().int().min(1).max(30).optional()}).strict().parse(call.args);emit({jarvisProposal:args});response={proposed:true,executed:false,scope:args};}
              }catch{response={error:"Tool unavailable or invalid scope"};}
              functionResponses.push({id:call.id,name:call.name,response});
            }
            jarvisToolsPending--;
            if(!closed)socket.send(JSON.stringify({toolResponse:{functionResponses}}));
          } else if (Array.isArray(calls) && calls.length) {
            if ((!retrievalEnabled && !popup.tutor && !popup.classroom) || calls.length > 8 || (toolCalls += calls.length) > 40) { fail("Textbook lookup limit reached."); return; }
            const functionResponses = calls.map((call: { id?: string; name?: string; args?: unknown }) => {
              if (popup.classroom && call.name === "draw_classroom_explanation") {
                const raw = call.args as Record<string, unknown> | undefined;
                let elements: unknown;
                if(typeof raw?.elementsJson === "string" && raw.elementsJson.length <= 12000) {
                  try { elements=JSON.parse(raw.elementsJson); } catch { /* retain simple flow */ }
                }
                const drawing = followupSchema.safeParse({title:raw?.title,steps:raw?.steps,question:raw?.question,elements});
                if (drawing.success) {
                  emit({ classroomDrawing: drawing.data });
                  return { id: call.id, name: call.name, response: { displayed: true, instruction: "Explain the drawing aloud." } };
                }
                return { id: call.id, name: call.name, response: { error: "Invalid classroom drawing" } };
              }
              if (popup.tutor && call.name === "show_teaching_board") {
                const board = boardSchema.safeParse(call.args);
                if (board.success) {
                  emit({ tutorBoard: board.data.markdown });
                  return { id: call.id, name: call.name, response: { displayed: true, instruction: "Continue the spoken teaching explanation now." } };
                }
                return { id: call.id, name: call.name, response: { error: "Invalid teaching board" } };
              }
              const requested = call.args as { scope?: string; exercise?: string; number?: number } | undefined;
              const reference = session.turnLookups++ === 0 && (requested?.scope === "all" || requested?.scope === "screen") ? detectReference(session.transcript) : null;
              const supplied = !reference && requested?.scope === "all" && typeof requested.number === "number" && typeof requested.exercise === "string" && session.turnLookups === 1 ? { ...requested, scope: "question" } : null;
              const response = retrievalEnabled && call.name === "get_textbook_context" ? lookup(reference ?? supplied ?? call.args) : { error: "Unknown tool" };
              session.retrieval.record({ evidence: "evidence" in response ? response.evidence : undefined, requested: requested?.scope, actual: "scope" in response ? response.scope : undefined, reason: reference ? "transcript reference" : supplied ? "structured reference" : "scope" in response && response.scope === "all" && requested?.scope !== "all" ? "narrow lookup fallback" : "model request" });
              return { id: call.id, name: call.name, response };
            });
            if (popup.tutor) {
              // Gemini 4 Live board calls are asynchronous. Acknowledge them at the
              // provider turn boundary, with scheduling on the response envelope.
              const immediate = functionResponses.filter(response => response.name !== "show_teaching_board");
              tutorBoardResponses.push(...functionResponses.filter(response => response.name === "show_teaching_board"));
              if (immediate.length) socket.send(JSON.stringify({ toolResponse: { functionResponses: immediate } }));
            } else socket.send(JSON.stringify({ toolResponse: { functionResponses } }));
          }
          if(popup.jarvis){
            const content=message.serverContent;
            const parts=content?.modelTurn?.parts;
            if(Array.isArray(parts))jarvisAudioFrames+=parts.filter((p:{inlineData?:{mimeType?:string;data?:string};thought?:boolean})=>!p.thought&&p.inlineData?.mimeType?.startsWith("audio/pcm")&&p.inlineData.data).length;
            if(typeof content?.outputTranscription?.text==="string")jarvisOutputChars+=content.outputTranscription.text.length;
            if(jarvisAudioFrames>0)clearTimeout(tutorRetryTimer);
            if(content?.turnComplete){
              // Some Live sessions emit an initial empty turn or an intermediate tool completion.
              if(!jarvisTurnOpen||jarvisToolsPending>0){return;}
              if(jarvisAudioFrames===0&&jarvisEmptyRetries===0){
                jarvisEmptyRetries++;
                emit({jarvisRetry:{inputChars:session.transcript.length,outputChars:jarvisOutputChars,audioFrames:0}});
                tutorRetryTimer=setTimeout(()=>{
                  if(closed||jarvisAudioFrames>0||!jarvisTurnOpen)return;
                  try{socket.send(JSON.stringify({realtimeInput:{text:"Respond aloud now to the administrator's last spoken request in the same language. If you did not hear a clear request, say so briefly and ask them to repeat it. Do not repeat any tool calls or claim any action was executed."}}));}catch{fail("JARVIS audio recovery failed.");}
                },300);
                return;
              }
              emit({jarvisTurnStats:{inputChars:session.transcript.length,outputChars:jarvisOutputChars,audioFrames:jarvisAudioFrames,retries:jarvisEmptyRetries}});
              jarvisTurnOpen=false;
            }
          }
          if (popup.tutor) {
            const content = message.serverContent;
            const parts = content?.modelTurn?.parts;
            if (Array.isArray(parts)) tutorAudioFrames += parts.filter((p: { inlineData?: { mimeType?: string; data?: string }; thought?: boolean }) => !p.thought && p.inlineData?.mimeType?.startsWith("audio/pcm") && p.inlineData.data).length;
            if (tutorAudioFrames > 0) clearTimeout(tutorRetryTimer);
            if (content?.turnComplete && tutorBoardResponses.length) {
              const scheduling = tutorAudioFrames > 0 ? "SILENT" : "WHEN_IDLE";
              const functionResponses = tutorBoardResponses.splice(0).map(response => ({ ...response, scheduling }));
              socket.send(JSON.stringify({ toolResponse: { functionResponses } }));
            }
            if (content?.turnComplete && tutorAudioFrames === 0) {
              // An empty completion can belong to the asynchronous board call,
              // not the spoken answer. Let the provider continue before prompting.
              if (tutorEmptyRetries === 0) {
                tutorEmptyRetries++;
                emit({ tutorRetry: "Waiting for Live speech after tool/empty turn" });
                tutorRetryTimer = setTimeout(() => {
                  if (closed || tutorAudioFrames > 0) return;
                  emit({ tutorRetry: "No speech after continuation; requesting spoken answer once" });
                  try { socket.send(JSON.stringify({ realtimeInput: { text: "Please answer the learner’s original question aloud now in natural Burmese. Continue any appropriate teaching board already displayed. Do not call the board tool again. Follow the mandatory English education safety policy." } })); } catch { fail("Tutor retry send failed."); }
                }, 3500);
              }
              // Do not mistake intermediate empty completions for final failure.
              // The browser's bounded first-audio deadline still triggers fallback.
              if (message.toolCall) emit({ toolCall: message.toolCall });
              return;
            }
          }
          if ((controller.desiredSize ?? 0) < -128) { fail("Audio consumer too slow."); return; }
          emit(message);
          if (popup.speaking && message.setupComplete) socket.send(JSON.stringify({ realtimeInput: { text: "Begin the selected textbook speaking exercise now. Greet the learner and ask the first relevant question aloud in English." } }));
          if (calls?.length || message.serverContent?.turnComplete) emit({ relayRetrieval: session.retrieval.snapshot() });
        } catch { fail("Invalid Gemini response."); }
      });
      socket.addEventListener("error", () => fail("Gemini WebSocket connection failed."));
      socket.addEventListener("close", event => fail("Gemini session closed (code " + event.code + ")."));
    },
    cancel() { cleanup(); },
  });
  return new Response(stream, { headers });
}
