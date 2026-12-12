import { useEffect, useState } from "react";
import { BookOpen, Languages } from "lucide-react";
import { AnswerTryBox, ToggleReveal } from "@/components/lesson/ExerciseKit";
import { Button } from "@/components/ui/button";
import { PracticeProgressProvider } from "@/lib/practiceProgress";

type Item = {text:string;translation:string;answer:string};
type SavedLesson = {key:string;title:string;instructions:string;items:Item[]};

function readLessons(uid:string):SavedLesson[] {
  const prefix="grammar-gen-account:"+uid+":";
  const result:SavedLesson[]=[];
  try {
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(!key?.startsWith(prefix))continue;
      try{
        const data=JSON.parse(localStorage.getItem(key)??"null");
        if(!Array.isArray(data?.items))continue;
        const items=data.items.filter((q:Item)=>typeof q?.text==="string"&&typeof q.answer==="string");
        if(!items.length)continue;
        const tail=key.slice(prefix.length).split(":");
        const title=typeof data.title==="string"?data.title:tail.slice(2,-1).join(":");
        result.push({key,title:title||"Saved grammar practice",instructions:data.instructions??tail.at(-1)??"",items});
      }catch{/* Ignore damaged entry. */}
    }
  }catch{/* Storage unavailable. */}
  return result.sort((a,b)=>a.title.localeCompare(b.title));
}

export function SavedGrammarLessons({userId}:{userId:string}){
  const [open,setOpen]=useState(false);
  const [lessons,setLessons]=useState<SavedLesson[]>([]);
  const [selected,setSelected]=useState<string|null>(null);
  useEffect(()=>{
    const refresh=()=>setLessons(readLessons(userId));
    refresh();
    window.addEventListener("storage",refresh);
    window.addEventListener("focus",refresh);
    return()=>{window.removeEventListener("storage",refresh);window.removeEventListener("focus",refresh);};
  },[userId,open]);
  const lesson=lessons.find(x=>x.key===selected);
  return <section className="my-4 rounded-2xl border bg-card p-4 space-y-3">
    <Button variant="ghost" className="w-full justify-start gap-2" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><BookOpen className="size-4"/>My AI Grammar Lessons ({lessons.length})</Button>
    {open&&<><p className="text-sm text-muted-foreground">Reopen previously generated grammar practice on this device, even offline.</p>
    {lesson?<><Button variant="outline" size="sm" onClick={()=>setSelected(null)}>Back to saved lessons</Button><h3 className="font-semibold">{lesson.title}</h3><p className="text-sm">{lesson.instructions}</p>
    <PracticeProgressProvider unit={Number(/Unit\s+(\d+)/i.exec(lesson.title)?.[1]??1)} skill="grammar">
    <ol className="space-y-3">{lesson.items.map((q,i)=><li key={i} className="rounded-xl border p-3"><p className="font-medium">{i+1}. {q.text}</p>{q.translation&&<ToggleReveal label="Translate Question" icon={Languages}>{q.translation}</ToggleReveal>}<AnswerTryBox correct={q.answer} question={q.text} instructions={lesson.instructions}/></li>)}</ol>
    </PracticeProgressProvider></>:lessons.length?lessons.map(l=><Button key={l.key} variant="outline" className="w-full justify-between h-auto whitespace-normal text-left" onClick={()=>setSelected(l.key)}>{l.title}<span className="text-xs ml-2">{l.items.length} questions</span></Button>):<p className="text-sm text-muted-foreground">No generated grammar practice saved on this device yet.</p>}</>}
  </section>;
}
