import {z} from "zod";
import {grade12TutorContext} from "@/lib/grade12TutorContext";
import {grade11LessonContext} from "@/lib/grade11LessonContext";
import {grade12Units,grade12SkillTopics} from "@/data/grade12/syllabus";
import {G11_SYLLABUS} from "@/data/grade11/syllabus";
import type {AvailableGrade12Unit} from "@/data/grade12/textbookUnits";
import {parsePastPaperImport} from "@/lib/past-papers/import-schema";
import {studentPaper} from "@/lib/past-papers/publication";
import type {SupabaseClient} from "@supabase/supabase-js";
const skills=["reading","grammar","vocabulary","writing","listening","speaking"] as const;
const grades=[10,11,12] as const;
const schema=z.object({grade:z.union([z.literal(10),z.literal(11),z.literal(12)]),unit:z.number().int().min(1).max(12).optional(),skill:z.enum(skills).optional(),scope:z.enum(["curriculum","lesson","paragraph","exercise"]),number:z.number().int().min(1).max(999).optional(),exercise:z.string().regex(/^[A-Za-z]$/).optional()}).strict();
const files=import.meta.glob<{default:unknown}>("/src/data/textbookUnit*.json");
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const str=(v:unknown)=>typeof v==="string"?v:"";
async function grade10(unit:number,skill:typeof skills[number]){
 const load=files["/src/data/textbookUnit"+unit+".json"];if(!load)return "";
 const data=obj((await load()).default);const section=[...arr(data.sections),...arr(data.lessons)].map(obj).find(s=>[s.lesson,s.type,s.title].some(v=>str(v).toLowerCase().includes(skill)));if(!section)return "";
 const heading="Grade 10 English · Unit "+unit+" · "+skill+" · "+str(section.topic||section.title);
 const blocks=[heading];const paragraphs=arr(obj(section.reading_passage).paragraphs);
 paragraphs.forEach((p,i)=>{const text=str(obj(p).english_text)||str(p);if(text)blocks.push("[Paragraph "+(i+1)+"] "+text);});
 const clean=(v:unknown):unknown=>Array.isArray(v)?v.map(clean):v&&typeof v==="object"?Object.fromEntries(Object.entries(obj(v)).filter(([k])=>!/answer|correct|solution|apposition_phrases|translation|^myanmar_text$/i.test(k)).map(([k,x])=>[k,clean(x)])):v;
 const refs=Object.fromEntries(Object.entries(section).filter(([k])=>!/^part_|reading_passage|comprehension|questions|bonusQuestions|pre_reading/.test(k)));blocks.push(JSON.stringify(clean(refs)));
 const groups={...section,...obj(section.comprehension)};
 for(const [key,value] of Object.entries(groups)){if(!/^part_[A-Z]$/i.test(key))continue;const group=obj(value),letter=key.slice(-1).toUpperCase();blocks.push(letter+". "+str(group.instructions));for(const [i,q] of arr(group.exercises).entries()){const row=obj(q);blocks.push("[Exercise "+letter+" · Question "+(i+1)+"] "+JSON.stringify(clean(row)));}}
 if(arr(section.questions).length)blocks.push(JSON.stringify(clean(section.questions)));
 return blocks.join("\n\n");
}
export function narrowEvidence(source:string,scope:"lesson"|"paragraph"|"exercise",number?:number,exercise?:string){
 if(!source.trim())return {error:"No stored source for this lesson."};
 if(scope==="lesson")return source.length<=12000?{evidence:source}:{evidence:source.slice(0,12000),partial:true,note:"Source excerpt only. Request a specific paragraph or exercise for exact evidence."};
 const markers=[...source.matchAll(/^\[(?:Paragraph (\d+)(?:\s*\|[^\]\n]+)?|(?:Exercise ([A-Z]) · )?Question (\d+)(?:\s*\|[^\]\n]+)?)\]/gm)];
 if(scope==="paragraph"){if(!number)return {error:"Specify the paragraph number."};const matches=markers.filter(m=>Number(m[1])===number);if(matches.length!==1)return {error:"Exact numbered paragraph not indexed in the stored source. Do not invent it."};const m=matches[0];const chunk=source.slice(m.index!,markers.find(x=>x.index!>m.index!)?.index??source.length).split(/\n\s*\n/)[0].trim();return {evidence:chunk};}
 if(!exercise)return {error:"Specify the exercise letter."};
 const matches=markers.filter(m=>m[2]===exercise.toUpperCase()&&(!number||Number(m[3])===number));if(!matches.length)return {error:"Exact exercise not indexed. Request the lesson source or clarify the reference."};
 const heading=source.split("\n").filter(line=>line.trim().startsWith(exercise.toUpperCase()+". "));const chunks=matches.map(m=>source.slice(m.index!,markers.find(x=>x.index!>m.index!)?.index??source.length).split(/\n\s*\n/)[0].trim());const evidence=[...heading,...chunks].join("\n\n");return evidence.length>12000?{evidence:evidence.slice(0,12000),partial:true}:{evidence};
}
export async function getAcademyTextbook(raw:unknown){const parsed=schema.safeParse(raw);if(!parsed.success)return {error:"Invalid textbook reference. Provide grade, unit, skill and scope."};const {grade,unit,skill,scope,number,exercise}=parsed.data;
 if(scope==="curriculum"){if(grade===12)return {source:"Grade 12 curriculum",units:grade12Units.map(u=>({unit:u.number,title:u.title,topics:grade12SkillTopics[u.number]}))};if(grade===11)return {source:"Grade 11 curriculum",units:G11_SYLLABUS.flatMap(u=>u.type==="unit"?[{unit:u.number,title:u.title,topics:u.skills.map(s=>({skill:s.kind,topic:s.detail}))}]:[])};const units=[];for(let n=1;n<=12;n++){const load=files["/src/data/textbookUnit"+n+".json"];if(load){const d=obj((await load()).default);units.push({unit:n,title:str(d.unitTitle),topics:arr(d.sections).map(obj).map(s=>({section:str(s.lesson||s.type),topic:str(s.topic||s.title)}))});}}return {source:"Grade 10 stored curriculum",units};}
 if(!unit||!skill)return {error:"Specify the unit and skill. Paragraph requests use reading."};
 if(scope==="paragraph"&&skill!=="reading")return {error:"Paragraph lookup requires reading."};
 const source=grade===12?grade12TutorContext(skill,unit as AvailableGrade12Unit):grade===11?grade11LessonContext(unit,skill).context:await grade10(unit,skill);
 return {source:"Grade "+grade+" Unit "+unit+" "+skill,...narrowEvidence(source,scope,number,exercise)};
}
export const academyTextbookDeclaration={name:"get_academy_textbook",description:"Retrieve exact Academy textbook source for Grades 10, 11, 12. REQUIRED before answering questions about a named unit, paragraph, textbook grammar or exercise. For first paragraph use scope paragraph, unit 1, skill reading, number 1. Use curriculum to locate a topic; do not guess. Only request the specific source needed.",parameters:{type:"OBJECT",properties:{grade:{type:"INTEGER",enum:grades},unit:{type:"INTEGER"},skill:{type:"STRING",enum:skills},scope:{type:"STRING",enum:["curriculum","lesson","paragraph","exercise"]},number:{type:"INTEGER"},exercise:{type:"STRING"}},required:["grade","scope"]}};
const paperSchema=z.object({year:z.number().int().min(1900).max(2100).optional(),region:z.string().max(100).optional(),paperCode:z.string().max(100).optional(),section:z.string().max(100).optional(),number:z.string().max(100).optional()}).strict();
export const academyPapersDeclaration={name:"get_published_papers",description:"Find published Grade 12 past examination papers by year, region or paper code. To retrieve an exact question provide a unique paper and section and question number. Never invent questions. No answer keys.",parameters:{type:"OBJECT",properties:{year:{type:"INTEGER"},region:{type:"STRING"},paperCode:{type:"STRING"},section:{type:"STRING"},number:{type:"STRING"}}}};
export async function getPublishedPapers(raw:unknown){const parsed=paperSchema.safeParse(raw);if(!parsed.success)return {error:"Invalid past paper reference."};const args=parsed.data;const {supabaseAdmin}=await import("@/integrations/supabase/client.server");const db=supabaseAdmin as unknown as SupabaseClient;let query=db.from("past_paper_drafts").select("id,exam_year,region,paper_code,paper_type").eq("grade",12).not("published_at","is",null);if(args.year)query=query.eq("exam_year",args.year);if(args.region)query=query.eq("region",args.region);if(args.paperCode)query=query.eq("paper_code",args.paperCode);const list=await query.order("exam_year",{ascending:false}).limit(20);if(list.error)return {error:"Published question bank unavailable."};if(!list.data?.length)return {error:"No matching published paper."};if(list.data.length!==1||!args.section)return {papers:list.data.map(({id,...paper})=>paper),note:"Choose a unique paper and section for exact questions."};const row=await db.from("past_paper_drafts").select("payload").eq("grade",12).eq("id",list.data[0].id).not("published_at","is",null).single();if(row.error||!row.data)return {error:"Paper unavailable."};const paper=studentPaper(parsePastPaperImport(JSON.stringify(row.data.payload)));const section=paper.sections.find(s=>s.key.toLowerCase()===args.section?.toLowerCase());if(!section)return {sections:paper.sections.map(s=>s.key),note:"Choose exact section."};const questions=args.number?section.questions.filter(q=>q.number===args.number):section.questions;if(!questions.length)return {error:"Question not found."};const evidence=JSON.stringify({year:paper.year,region:paper.region,paperCode:paper.paperCode,section:section.key,instructions:section.instructions,passages:section.passages,expressions:section.expressions,questions});return evidence.length>12000?{evidence:evidence.slice(0,12000),partial:true,note:"Request a narrower question."}:{evidence};}
