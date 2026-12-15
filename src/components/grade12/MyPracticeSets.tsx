import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useAuth } from "@/components/AuthGate";
import { Button } from "@/components/ui/button";
import { examPracticeItems } from "@/lib/past-papers/exam-practice";
import { practiceCategories } from "@/lib/past-papers/student-ui";
import { isSavedExam, type SavedExam } from "@/lib/offline-exams";
import { useLearningRecords } from "@/lib/use-learning";
import type { TopicItem } from "@/lib/past-papers/topic-bank";

function part(row: SavedExam) {
  return (
    row.paper.configKey
      ?.split("|")
      .find((item) => item.startsWith("practice-set:"))
      ?.slice(13) ?? ""
  );
}
function title(row: SavedExam) {
  return (
    row.paper.configKey
      ?.split("|")
      .find((item) => item.startsWith("practice-topic:"))
      ?.slice(15) ||
    practiceCategories.find((category) => category.id === part(row))?.label ||
    row.paper.title
  );
}

export function MyPracticeSets({ onOpen, embedded=false }: { onOpen: (items: TopicItem[], id: string) => void; embedded?:boolean }) {
  const { account, sync } = useAuth();
  const { records, ready, error } = useLearningRecords<SavedExam>(account?.id, "practiceSet");
  const [limits, setLimits] = useState<Record<string,number>>({});
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const matching = records
    .map(({ data }) => data)
    .filter(isSavedExam)
    .filter((row) => (title(row)+" "+row.paper.title+" Section "+part(row)).toLowerCase().includes(search.trim().toLowerCase()))
    .sort(
      (a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "") || b.id.localeCompare(a.id),
    );
  const groups=new Map<string,SavedExam[]>();
  for(const row of matching){const key=part(row)||"other";groups.set(key,[...(groups.get(key)??[]),row]);}
  const order=[...practiceCategories.map(c=>c.id),"other"] as string[];
  const grouped=[...groups].sort(([a],[b])=>(order.indexOf(a)<0?999:order.indexOf(a))-(order.indexOf(b)<0?999:order.indexOf(b)));
  return (
    <div className="space-y-3">
      {!embedded&&<h2 className="text-xl font-bold">My Practice Sets</h2>}
      {!account ? (
        <p>Sign in to view your saved practice.</p>
      ) : (
        <>
          <input
            aria-label="Search practice sets"
            placeholder="Search practice sets"
            className="w-full rounded-lg border bg-card p-3"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setLimits({});
            }}
          />
          {(message || error) && (
            <p role="alert" className="text-sm text-destructive">
              {message || "Could not read saved practice sets."}
            </p>
          )}
          {!ready || !sync.prepared ? (
            <p role="status">Saved practice sets are still being prepared.</p>
          ) : (
            matching.length === 0 && (
              <p>
                {search ? "No practice sets match your search." : "No saved practice sets yet."}
              </p>
            )
          )}
          {grouped.map(([key,rows])=>{
            const label=practiceCategories.find(c=>c.id===key)?.label??"Other practice sets";
            const limit=limits[key]??10;
            return <details key={key} className="group rounded-xl border bg-card">
              <summary className="flex cursor-pointer list-none items-center gap-3 p-3 [&::-webkit-details-marker]:hidden">
                <span className="grid min-w-10 shrink-0 place-items-center rounded-lg bg-primary/10 px-2 py-2 text-sm font-semibold text-primary">{key==="other"?"—":key}</span>
                <span className="min-w-0 flex-1 font-semibold">{label}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{rows.length} {rows.length===1?"set":"sets"}</span>
                <ChevronDown className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" aria-hidden="true"/>
              </summary>
              <div className="space-y-2 border-t p-3">
                {rows.slice(0,limit).map((row,i)=><div key={row.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{title(row)===label?"Set "+(i+1):title(row)}</p>
                    <p className="text-xs text-muted-foreground">{row.created_at?new Date(row.created_at).toLocaleDateString():"Saved practice"}{row.paper.units?.length?" · Unit "+row.paper.units.join(", "):row.unit?" · Unit "+row.unit:""}</p>
                  </div>
                  <Button size="sm" onClick={()=>{const items=examPracticeItems(row.paper,part(row));if(items.length){setMessage("");onOpen(items,row.id);}else setMessage("This set does not contain usable questions.");}}>Open practice</Button>
                </div>)}
                {rows.length>limit&&<Button size="sm" variant="outline" onClick={()=>setLimits(old=>({...old,[key]:limit+10}))}>Load more</Button>}
              </div>
            </details>;
          })}
        </>
      )}
    </div>
  );
}
