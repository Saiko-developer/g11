export const practiceCategories=[{id:"I",label:"Vocabulary"},{id:"II",label:"Multiple Choice"},{id:"III",label:"Grammar"},{id:"IV-A",label:"Poetry"},{id:"IV-B",label:"Textbook Questions"},{id:"V",label:"Seen Passage"},{id:"VI",label:"Unseen Passage"},{id:"VII",label:"Dialogue & Exchanges"},{id:"VIII",label:"Letter"},{id:"IX",label:"Essay"}];
export function questionCategory(key:string){const normalized=key.trim().toUpperCase();if(/^TV\s*\(B\)\.?$/.test(normalized))return "IV-B";if(/^VIEL\.?$/.test(normalized))return "VIII";const m=/^\s*(VIII|VII|III|VI|IV|IX|II|V|I)(?=$|[\s.:(\[\-])/i.exec(key);if(!m)return "";const roman=m[1].toUpperCase();if(roman==="IV"){const part=/^\s*IV[\s.:(\-]*([AB])\b/i.exec(key)?.[1]?.toUpperCase();return part?"IV-"+part:"IV";}return roman;}
export function parseMultipleChoice(text:string){
 const matches=[...text.matchAll(/(?:^|\s)\(([ABC])\)\s*/g)];
 if(matches.length!==3||matches.map(m=>m[1]).join("")!=="ABC")return null;
 const prompt=text.slice(0,matches[0].index).trim();
 const options=matches.map((m,i)=>({label:m[1],value:text.slice(m.index!+m[0].length,matches[i+1]?.index??text.length).trim()}));
 return prompt&&options.every(o=>o.value)?{prompt,options}:null;
}
