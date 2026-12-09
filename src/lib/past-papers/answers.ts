import {z} from "zod";
import type {PastPaperImport} from "./import-schema";
export const answerInput=z.object({sectionKey:z.string().min(1).max(500),instructions:z.string().max(50000),passages:z.array(z.object({key:z.string(),text:z.string().max(50000)})).max(100),expressions:z.array(z.string().max(50000)).max(50).optional(),sharedContext:z.array(z.object({key:z.string(),text:z.string().max(50000),sourceSection:z.string().max(500)})).max(100).optional(),dialogueContext:z.array(z.object({number:z.string(),text:z.string().max(50000)})).max(300).optional(),questions:z.array(z.object({number:z.string(),text:z.string().max(50000),marks:z.number().nullable(),passageKey:z.string().optional()})).min(1).max(5)}).refine(v=>JSON.stringify(v).length<=120000,"Section context too long");
const suggestion=z.strictObject({number:z.string(),status:z.enum(["answered","needs_review"]),acceptedAnswers:z.array(z.string().trim().min(1).max(12000)).max(12),markingCriteria:z.string().max(12000),explanation:z.string().max(12000),topics:z.array(z.string().trim().min(1).max(500)).max(12),reason:z.string().max(1000)});
export type AnswerSuggestion=z.infer<typeof suggestion>;
export function parseAnswerSuggestions(raw:string,expected:string[]){
 const data=z.array(suggestion).parse(JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,"")));
 if(data.length!==expected.length||new Set(data.map(s=>s.number)).size!==expected.length||data.some(s=>!expected.includes(s.number)))throw Error("Answer identifiers do not match the requested questions.");
 return data;
}
type Question=PastPaperImport["sections"][number]["questions"][number];
export function applySuggestion(q:Question,s:AnswerSuggestion):Question{
 if(q.number!==s.number||s.status!=="answered"||(!s.acceptedAnswers.length&&!s.markingCriteria.trim()))return q;
 return {...q,acceptedAnswers:s.acceptedAnswers,markingCriteria:s.markingCriteria.trim()||undefined,explanation:s.explanation.trim()||undefined,topics:s.topics,aiAnswerPending:true};
}
