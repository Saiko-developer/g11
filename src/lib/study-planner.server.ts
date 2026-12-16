import {z} from "zod";
import {freeProviders,freeCompletion} from "@/lib/past-papers/free-providers.server";
import {parseJson} from "@/lib/ai-json.server";
import {getDirectGeminiChatModel} from "@/lib/ai-gateway.server";
import {generateText} from "ai";
import {untrusted} from "@/lib/api-guard.server";
const candidate=z.object({index:z.number().int().min(0).max(199),unit:z.number().int().min(1).max(12),skill:z.enum(["vocabulary","reading","grammar","listening","speaking","writing"]),title:z.string().max(300),state:z.enum(["proficient","needs-practice","reviewed","not-assessed"]),due:z.boolean(),focus:z.boolean(),assessed:z.number().int().nonnegative(),matched:z.number().int().nonnegative(),sections:z.array(z.enum(["I","II","III","IV-A","IV-B","V","VI","VII","VIII","IX"])).max(3)});
const input=z.object({candidates:z.array(candidate).min(1).max(200),coverage:z.enum(["","new","some","all"]).optional(),unitPlan:z.boolean().optional()});
const output=z.object({index:z.number().int(),sections:z.array(z.string()).max(2),reason:z.string().min(1).max(300)});
const last=new Map<string,number>();
export async function chooseStudyObjective(body:unknown,uid:string){
 const parsed=input.safeParse(body);
 if(!parsed.success)return Response.json({error:"Invalid study candidates."},{status:400});
 const candidates=parsed.data.candidates;
 if(new Set(candidates.map(c=>c.index)).size!==candidates.length)return Response.json({error:"Duplicate objective IDs."},{status:400});
 const full=parsed.data.unitPlan===true;
 if(full&&new Set(candidates.map(c=>c.unit)).size!==1)return Response.json({error:"Select one unit."},{status:400});
 const fallback=()=>Response.json(full?{order:candidates.map(c=>c.index),reason:"Follow the curriculum sequence and review weak objectives.",planner:"Curriculum fallback"}:{index:candidates[0].index,sections:candidates[0].sections.slice(0,2),reason:"Follow the next unfinished curriculum objective and revisit weak skills.",planner:"Curriculum fallback"});
 const now=Date.now();
 if(now-(last.get(uid)??0)<15000)return fallback();
 if(last.size>2000)for(const [k,v] of last)if(now-v>60000)last.delete(k);
 last.set(uid,now);
 const system=full?"You are a Myanmar Grade 12 English curriculum planner. Order ALL supplied objectives for one unit into a coherent learning sequence. Include every index exactly once. Prefer vocabulary foundations, reading, grammar, listening, speaking and writing, adapting for weaknesses and prior knowledge. Do not omit or invent objectives. Return only JSON {order:[integer],reason:string} with a short student-friendly reason.":"You are an English curriculum planning specialist for Myanmar Grade 12. Select exactly ONE supplied candidate. Respect earliest unfinished unit, prioritize vocabulary before reading for beginners, relevant weak skills, corrective practice and due review. Do not equate completion with mastery. Prefer first listed objective unless evidence justifies a different candidate. Select up to two related exam sections from its allowed sections only (none for listening). Output raw JSON {index,sections,reason}; concise English reason, no teaching content.";
 const prompt=untrusted("curriculum_candidates",parsed.data,60000);
 function accept(raw:string,planner:string){
  if(full){
   const result=z.object({order:z.array(z.number().int()).max(200),reason:z.string().min(1).max(300)}).parse(parseJson<unknown>(raw));
   if(result.order.length!==candidates.length||new Set(result.order).size!==candidates.length||result.order.some(i=>!candidates.some(c=>c.index===i)))throw Error("Incomplete unit plan");
   return Response.json({...result,planner});
  }
  const result=output.parse(parseJson<unknown>(raw));
  const chosen=candidates.find(c=>c.index===result.index);
  if(!chosen||result.sections.some(s=>!chosen.sections.some(section=>section===s)))throw Error("Invalid selection");
  return Response.json({...result,sections:[...new Set(result.sections.length?result.sections:chosen.sections.slice(0,2))],planner});
 }
 // One free provider attempt, then direct Gemini fallback; never use Lovable credits.
 try{const r=await freeCompletion(freeProviders[1],system,prompt);return accept(r.text,"Kilo · "+r.model);}catch{}
 try{const model=getDirectGeminiChatModel();if(model){const r=await generateText({model,system,prompt,maxOutputTokens:full?2500:500,maxRetries:0,abortSignal:AbortSignal.timeout(12000)});return accept(r.text,"Gemini · "+model.modelId);}}catch{}
 return fallback();
}
