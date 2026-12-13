import { useState } from "react";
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

export function MyPracticeSets({ onOpen }: { onOpen: (items: TopicItem[], id: string) => void }) {
  const { account, sync } = useAuth();
  const { records, ready, error } = useLearningRecords<SavedExam>(account?.id, "practiceSet");
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const matching = records
    .map(({ data }) => data)
    .filter(isSavedExam)
    .filter((row) => title(row).toLowerCase().includes(search.trim().toLowerCase()))
    .sort(
      (a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "") || b.id.localeCompare(a.id),
    );
  return (
    <div className="space-y-3">
      <h2 className="text-xl font-bold">My Practice Sets</h2>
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
              setLimit(10);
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
          {matching.slice(0, limit).map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4"
            >
              <div className="flex-1">
                <p className="text-xs text-primary">Section {part(row)}</p>
                <p className="font-semibold">{title(row)}</p>
                {row.created_at && (
                  <p className="text-xs text-muted-foreground">
                    {new Date(row.created_at).toLocaleDateString()}
                  </p>
                )}
              </div>
              <Button
                onClick={() => {
                  const items = examPracticeItems(row.paper, part(row));
                  if (items.length) {
                    setMessage("");
                    onOpen(items, row.id);
                  } else setMessage("This set does not contain usable questions.");
                }}
              >
                Open practice
              </Button>
            </div>
          ))}
          {matching.length > limit && (
            <Button variant="outline" onClick={() => setLimit(limit + 10)}>
              Load more
            </Button>
          )}
        </>
      )}
    </div>
  );
}
