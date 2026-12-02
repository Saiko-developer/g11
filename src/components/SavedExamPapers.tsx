import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { EXAM_PAPERS_PAGE_SIZE, savedExamLink } from "@/lib/saved-exams";

const columns =
  "id,unit,created_at,title:paper->>title,grade:paper->>grade,configKey:paper->>configKey";
type SavedPaper = {
  id: string;
  unit: number;
  created_at: string;
  title: string | null;
  grade: string | null;
  configKey: string | null;
};

export function SavedExamPapers({ userId }: { userId: string }) {
  const [papers, setPapers] = useState<SavedPaper[]>([]);
  const [page, setPage] = useState(0);
  const [retry, setRetry] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    void (async () => {
      try {
        const start = page * EXAM_PAPERS_PAGE_SIZE;
        const { data, error } = await supabase
          .from("exam_generations")
          .select(columns)
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(start, start + EXAM_PAPERS_PAGE_SIZE)
          .abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error) throw error;
        const rows = data.slice(0, EXAM_PAPERS_PAGE_SIZE) as SavedPaper[];
        setPapers((previous) =>
          page === 0
            ? rows
            : [...new Map([...previous, ...rows].map((paper) => [paper.id, paper])).values()],
        );
        setHasMore(data.length > EXAM_PAPERS_PAGE_SIZE);
        setStatus("ready");
      } catch {
        if (!controller.signal.aborted) setStatus("error");
      }
    })();
    return () => controller.abort();
  }, [userId, page, retry]);

  return (
    <section
      id="my-exam-papers"
      aria-labelledby="my-exam-papers-title"
      className="my-5 scroll-mt-24 rounded-2xl border border-border bg-card p-4"
    >
      <h2 id="my-exam-papers-title" className="font-bold">
        My Exam Papers
      </h2>
      {status === "loading" && (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          Loading saved papers…
        </p>
      )}
      {status === "error" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            Could not load your saved papers.
          </p>
          <Button variant="outline" size="sm" onClick={() => setRetry((value) => value + 1)}>
            Try again
          </Button>
        </div>
      )}
      {status === "ready" && papers.length === 0 && (
        <p className="mt-2 text-sm text-muted-foreground">
          Papers you generate in Exam Builder will appear here.
        </p>
      )}
      <ul className="mt-1 divide-y divide-border">
        {papers.map((paper) => {
          const link = savedExamLink(paper);
          return (
            <li
              key={paper.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
            >
              <div>
                <p className="font-medium">{paper.title ?? `Unit ${paper.unit} Mock Exam`}</p>
                <p className="text-xs text-muted-foreground">
                  {link.search.grade ? `Grade ${link.search.grade} · ` : ""}
                  <time dateTime={paper.created_at}>
                    {new Date(paper.created_at).toLocaleString()}
                  </time>
                </p>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link {...link}>Open paper</Link>
              </Button>
            </li>
          );
        })}
      </ul>
      {hasMore && status === "ready" && (
        <Button variant="ghost" size="sm" onClick={() => setPage((value) => value + 1)}>
          Show more papers
        </Button>
      )}
    </section>
  );
}
