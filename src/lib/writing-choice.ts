export function isWritingSection(section?:string){return section==="VIII"||section==="IX";}
export function writingSetComplete<T extends {id:string}>(items:readonly T[],checked:Record<string,boolean>,section?:string){
 return items.length>0&&(isWritingSection(section)?items.some(q=>checked[q.id]):items.every(q=>checked[q.id]));
}
/** Select a prompt without treating unused alternatives as completed or incorrect. */
export function selectedWritingId<T extends {id:string}>(items:readonly T[],checked:Record<string,boolean>,answers:Record<string,string>,selected?:string){
 return items.find(q=>q.id===selected)?.id??items.find(q=>checked[q.id])?.id??items.find(q=>answers[q.id]?.trim())?.id;
}
