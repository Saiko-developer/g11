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
  input: { system: string; prompt: string; images?: string[]; maxOutputTokens?: number },
) {
  if (operation === "exam.grade" && process.env.OWL_ACADEMY_BRIDGE_GRADING !== "true") return null;
  const result = answer.safeParse(
    await bridgePost("studio", "/api/academy-bridge/ai", { operation, ...input }, 62000),
  );
  return result.success && result.data.operation === operation ? result.data : null;
}
