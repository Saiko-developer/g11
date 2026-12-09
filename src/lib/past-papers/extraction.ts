import { z } from "zod";
import { pastPaperImportSchema } from "./import-schema";
export const MISSING_SECTION_INSTRUCTIONS="[ADMIN REVIEW: SECTION INSTRUCTIONS NOT PRESENT ON THIS PAGE]";
export const extractionInput=z.object({
 mime:z.enum(["text/plain","application/pdf","image/jpeg","image/png","image/webp","application/vnd.openxmlformats-officedocument.wordprocessingml.document"]),
 base64:z.string().min(4).max(5600000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
 year:z.number().int().min(2024).max(2100),
 region:z.string().trim().min(1).max(500),
 paperCode:z.string().trim().min(1).max(500),
 sourceReference:z.string().trim().min(1).max(500),
 paperType:z.enum(["matriculation","official_sample","school_mock"])
});
export const extractionOutput=z.strictObject({
 totalMarks:z.number().positive().max(100).nullable(),
 durationMinutes:z.number().int().positive().max(600).nullable(),
 sections:z.array(z.unknown()).min(1).max(30),
 warnings:z.array(z.string().min(1).max(1000)).max(200)
});
export function normalizeExtraction(value:unknown,metadata:Pick<z.infer<typeof extractionInput>,"year"|"region"|"paperCode"|"sourceReference"|"paperType">){
 const r=extractionOutput.parse(normalizeProviderShape(value));
 const paper=pastPaperImportSchema.parse({schemaVersion:1,grade:12,subject:"English",year:metadata.year,region:metadata.region,paperCode:metadata.paperCode,sourceReference:metadata.sourceReference,paperType:metadata.paperType,totalMarks:r.totalMarks,durationMinutes:r.durationMinutes,sections:r.sections});
 return {paper,warnings:[...r.warnings,...paper.sections.filter(s=>s.instructions===MISSING_SECTION_INSTRUCTIONS).map(s=>"Section "+s.key+": instructions absent on this page. Reconcile with the original before publication.")]};
}
export function checkFileSignature(bytes:Uint8Array,mime:string){
 const starts=(...v:number[])=>v.every((b,i)=>bytes[i]===b);
 const ok=mime==="application/pdf"?starts(37,80,68,70,45):mime==="image/jpeg"?starts(255,216,255):mime==="image/png"?starts(137,80,78,71,13,10,26,10):mime==="image/webp"?starts(82,73,70,70)&&String.fromCharCode(...bytes.slice(8,12))==="WEBP":mime==="application/vnd.openxmlformats-officedocument.wordprocessingml.document"?starts(80,75,3,4):false;
 if(!ok)throw new Error("File content does not match its selected format.");
}

 // Only repair representation, never guess question text, marks or answers.
 function object(value:unknown):Record<string,unknown>|null{return value!==null&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:null;}
 function numeric(value:unknown){if(value===undefined||value===null||value==="")return null;if(typeof value==="string"&&/^\d+(?:\.\d+)?$/.test(value.trim()))return Number(value);return value;}
 function identifier(value:unknown){return typeof value==="number"&&Number.isFinite(value)?String(value):value;}
 export function normalizeProviderShape(value:unknown):unknown{
  const root=object(value);if(!root)return value;
  return {...root,totalMarks:numeric(root.totalMarks),durationMinutes:numeric(root.durationMinutes),warnings:root.warnings??[],sections:Array.isArray(root.sections)?root.sections.map(s=>{
   const section=object(s);if(!section)return s;
   const raw=section.instructions;
   const instructions=raw==null||(typeof raw==="string"&&!raw.trim())||(Array.isArray(raw)&&raw.length===0)?MISSING_SECTION_INSTRUCTIONS:Array.isArray(raw)&&raw.every(x=>typeof x==="string")?raw.join("\n").trim()||MISSING_SECTION_INSTRUCTIONS:raw;
   return {...section,instructions,key:identifier(section.key),marks:numeric(section.marks),passages:Array.isArray(section.passages)?section.passages.map(p=>{const passage=object(p);return passage?{...passage,key:identifier(passage.key)}:p;}):section.passages,questions:Array.isArray(section.questions)?section.questions.map(q=>{
    const question=object(q);if(!question)return q;
    const next={...question,number:identifier(question.number),marks:numeric(question.marks)} as Record<string,unknown>;
    if(next.passageKey===null||next.passageKey==="")delete next.passageKey;else if(next.passageKey!==undefined)next.passageKey=identifier(next.passageKey);
    if(next.markingCriteria===null||next.markingCriteria==="")delete next.markingCriteria;
    return next;
   }):section.questions};
  }):root.sections};
 }
