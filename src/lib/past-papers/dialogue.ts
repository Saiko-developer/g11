import type {PastPaperImport} from "./import-schema";
type Section=Pick<PastPaperImport["sections"][number],"key"|"instructions"|"expressions"|"passages">;
export function isDialogue(s:Section){return /dialogue|conversation/i.test(s.instructions);}
export function isExpressionBox(p:{key:string}){return /^(?:box|expressions?|expression box|word box|options|choices)$/i.test(p.key.trim());}
export function expressionBoxes(s:Section){return s.passages.filter(isExpressionBox);}
export function splitSpeaker(text:string){const m=/^([^:\n]{1,40}):\s*([\s\S]*)$/.exec(text);return m?{speaker:m[1].trim(),line:m[2]}:null;}
