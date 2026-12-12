import { bridgePost } from "./academy-bridge.server";
import { z } from "zod";

const answer = z.object({
  id: z.string().uuid(),
  operation: z.enum(["exam.generate", "exam.grade"]),
  provider: z.string().max(100),
  model: z.string().max(200),
  result: z.record(z.string(), z.unknown()),
});

export async function studioExam(
  operation: "exam.generate" | "exam.grade",
  input: { system: string; prompt: string; images?: string[]; maxOutputTokens?: number; grade?: 10 | 11 | 12 },
) {
  if (operation === "exam.grade" && process.env.OWL_ACADEMY_BRIDGE_GRADING !== "true") return null;
  const result = answer.safeParse(
    await bridgePost("studio", "/api/academy-bridge/ai", { operation, ...input }, 62000),
  );
  return result.success && result.data.operation === operation ? result.data : null;
}

type Grade = 10 | 11 | 12;
type Generation = "exam.practice" | "grammar.exercises" | "grammar.questions" | "grammar.explain" | "study.plan";
export const studioGenerationUnavailable = () =>
  Response.json({error:"Owl Studio generation is temporarily unavailable. Please try again shortly."},
    {status:503,headers:{"Retry-After":"15","Cache-Control":"no-store"}});

export async function studioGenerate<T>(operation:Generation, grade:Grade,
  input:{system:string;prompt:string;maxOutputTokens?:number}, signal?:AbortSignal):Promise<T>{
  const requestId=crypto.randomUUID();
  const envelope=answer.extend({id:z.literal(requestId),operation:z.literal(operation),result:z.unknown()});
  const value=envelope.safeParse(await bridgePost("studio","/api/academy-bridge/ai",
    {operation,grade,requestId,...input},62000,signal));
  if(!value.success)throw Error("STUDIO_UNAVAILABLE");
  // The route still validates the existing operation-specific result before accepting it.
  return value.data.result as T;
}
