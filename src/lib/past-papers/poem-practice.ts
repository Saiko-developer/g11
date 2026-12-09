import {textbookPoems} from "@/data/grade12/poems";
import {grade12Reviews} from "@/data/grade12/syllabus";
import type {TopicItem} from "./topic-bank";
export const poemTiles=grade12Reviews.map((r,i)=>({title:r.poem,page:r.poemPage,index:i,available:!!textbookPoems[i]?.stanzas?.length}));
export function shuffled<T>(items:readonly T[]):T[]{const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
export function poemPool(index:number):TopicItem[]{
 return textbookPoems.flatMap((p,i)=>index!==-1&&index!==i?[]:(p.stanzas??[]).flatMap(([stanza],si)=>{
 const lines=stanza.split("\n").filter(l=>l.trim());
 return lines.flatMap((line,li)=>[...line.matchAll(/[A-Za-z][A-Za-z’'-]{3,}/g)].map(m=>{const pos=m.index??0;const blank=line.slice(0,pos)+"______"+line.slice(pos+m[0].length);const text=li>0?lines[li-1]+"\n"+blank:blank+(lines[li+1]?"\n"+lines[li+1]:"");return {id:"poem:"+i+":"+si+":"+li+":"+pos,topic:grade12Reviews[i].poem,text,answer:m[0],hint:"",source:"Original poem · "+grade12Reviews[i].poem,instruction:"Complete the lines of verse.",category:"poetry"};}));
 }));
}
export function randomPoemSet(index:number,count:number,previous:readonly string[]=[]){const pool=poemPool(index),used=new Set(previous),seen=new Set<string>();return [...shuffled(pool.filter(q=>!used.has(q.id))),...shuffled(pool.filter(q=>used.has(q.id)))].filter(q=>{const line=q.id.split(":").slice(0,-1).join(":");if(seen.has(line))return false;seen.add(line);return true;}).slice(0,count);}
