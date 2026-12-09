import type {PastPaperImport} from "./import-schema";
type Section=PastPaperImport["sections"][number];
export function readingFamily(key:string){const m=/^\s*(VI|V)(?=$|[\s.:(\[])/i.exec(key);return m?.[1].toUpperCase()??null;}
export function sharedPassages(sections:Section[],section:Section){
 const family=readingFamily(section.key);if(!family||section.passages.length)return [];
 const candidates=sections.filter(s=>s!==section&&readingFamily(s.key)===family&&s.passages.length);
 // Only inherit if there is one unambiguous source section.
 if(candidates.length!==1)return [];
 return candidates[0].passages.map(p=>({key:p.key,text:p.text,sourceSection:candidates[0].key}));
}
export function isTextbookQuestion(key:string){return /^\s*(?:IV|V)(?=$|[\s.:(\[])/i.test(key);}
const stop=new Set("a an the of to in is are was were be been being for and or but by as at on it this that these those what why how when which who do does did can could would should will have has had with from their they them you your we our he she his her i me my not all some each than more most".split(" "));
export function rankedReadings(question:string,readings:{unit:number;passage:string}[],limit=2){
 const words=(s:string)=>new Set((s.toLowerCase().match(/[a-z]+/g)??[]).filter(w=>w.length>2&&!stop.has(w)));
 const terms=words(question);
 return readings.map(r=>{const tokens=words(r.passage);return {r,score:[...terms].filter(t=>tokens.has(t)).reduce((sum,t)=>sum+Math.log(1+readings.length/(1+readings.filter(x=>words(x.passage).has(t)).length)),0)};}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,limit).map(x=>x.r);
}
