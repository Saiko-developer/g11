import {z} from "zod";
export const splitInput=z.object({source:z.string().trim().min(1).max(20000),instructions:z.string().max(50000)});
const output=z.array(z.string().trim().min(1).max(5000)).min(2).max(50);
const canonical=(s:string)=>s.replace(/\s+/g,"");
export function parseExpressionSplit(raw:string,source:string){
 const choices=output.parse(JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,"")));
 if(canonical(choices.join(""))!==canonical(source))throw Error("Split changed source characters. Use manual editing instead.");
 return choices;
}
export function parsePastedExpressions(raw:string){return output.parse(raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean));}
