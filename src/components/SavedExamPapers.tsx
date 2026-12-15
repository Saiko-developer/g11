import { isSavedExam, type SavedExam } from "@/lib/offline-exams";
import { useLearningRecords } from "@/lib/use-learning";
import { Link } from "@tanstack/react-router";
import { useEffect, useId, useState } from "react";
import { ChevronDown, ChevronRight, FileText, Search } from "lucide-react";
import { useAuth } from "@/components/AuthGate";
import { Input } from "@/components/ui/input";
import type { Grade } from "@/lib/examBlueprint";
import { Button } from "@/components/ui/button";
import { EXAM_PAPERS_PAGE_SIZE, savedExamLink } from "@/lib/saved-exams";

export function AccountExamPapers({ grade, origin, initiallyOpen=false }: { grade: Grade; origin?: "grade12"; initiallyOpen?:boolean }) {
  const { account } = useAuth();
  const userId = account?.id;
  return userId ? (
    <SavedExamPapers key={userId} userId={userId} grade={grade} origin={origin} initiallyOpen={initiallyOpen} />
  ) : null;
}

export function SavedExamPapers({
  userId,
  grade,
  origin,
  initiallyOpen=false,
}: {
  initiallyOpen?:boolean;
  userId: string;
  grade?: Grade;
  origin?: "grade12";
}) {
  const panelId = useId();
  const titleId = useId();
  const [open, setOpen] = useState(initiallyOpen);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [gradeFilter, setGradeFilter] = useState<Grade | "">("");

  useEffect(() => {
    const timeout = window.setTimeout(() => setSearch(query.trim()), 250);
    return () => window.clearTimeout(timeout);
  }, [query]);

  const selectedGrade = grade ?? (gradeFilter || undefined);
  return (
    <section
      id="my-exam-papers"
      aria-labelledby={titleId}
      className="my-4 scroll-mt-24 overflow-hidden rounded-2xl border border-border bg-card"
    >
      <h2 className="text-base">
        <button
          id={titleId}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <FileText aria-hidden="true" className="size-4" />
          </span>
          <span className="flex-1 font-semibold">My Exam Papers</span>
          {grade && <span className="text-xs text-muted-foreground">Grade {grade}</span>}
          <ChevronDown
            aria-hidden="true"
            className={`size-4 shrink-0 text-muted-foreground motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h2>
      <div id={panelId} hidden={!open}>
        {open && (
          <div className="space-y-3 border-t border-border px-4 pb-4 pt-3">
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-40 flex-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  aria-label="Search exam papers"
                  placeholder="Search by paper title"
                  value={query}
                  maxLength={120}
                  onChange={(event) => setQuery(event.target.value)}
                  className="bg-background pl-9"
                />
              </div>
              {grade === undefined && (
                <select
                  aria-label="Filter by grade"
                  value={gradeFilter}
                  onChange={(event) =>
                    setGradeFilter(event.target.value ? (Number(event.target.value) as Grade) : "")
                  }
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">All grades</option>
                  <option value={10}>Grade 10</option>
                  <option value={11}>Grade 11</option>
                  <option value={12}>Grade 12</option>
                </select>
              )}
            </div>
            <ExamPaperList
              key={JSON.stringify([userId, selectedGrade, search])}
              userId={userId}
              grade={selectedGrade}
              origin={origin}
              search={search}
            />
          </div>
        )}
      </div>
    </section>
  );
}

function ExamPaperList({
  userId,
  grade,
  origin,
  search,
}: {
  userId: string;
  grade?: Grade;
  origin?: "grade12";
  search: string;
}) {
  const { sync } = useAuth();
  const { records, ready, error } = useLearningRecords<SavedExam>(userId, "paper");
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<"newest" | "oldest">("newest");
  const matching = records
    .map(({ data }) => data)
    .filter(isSavedExam)
    .map(({ id, unit, created_at, paper }) => ({
      id,
      unit,
      created_at,
      title: paper.title,
      grade: paper.grade,
      configKey: paper.configKey,
    }))
    .filter(
      (paper) =>
        (!grade || (savedExamLink(paper).search.grade ?? 10) === grade) &&
        paper.title.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
    )
    .sort(
      (a, b) =>
        (sort === "newest" ? -1 : 1) *
        ((a.created_at ?? "").localeCompare(b.created_at ?? "") || a.id.localeCompare(b.id)),
    );
  const papers = matching.slice(0, (page + 1) * EXAM_PAPERS_PAGE_SIZE);
  const hasMore = papers.length < matching.length;
  const status = error ? "error" : ready ? "ready" : "loading";

  return (
    <>
      {status === "error" && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            Could not load your saved papers.
          </p>
        </div>
      )}
      {status === "ready" && !sync.prepared && (
        <p role="status" className="text-sm text-muted-foreground">
          {sync.state === "syncing"
            ? "Preparing saved papers…"
            : "Some saved papers may still need to sync."}
        </p>
      )}
      {papers.length > 0 && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Sort{" "}
          <select
            className="rounded border bg-background p-1"
            value={sort}
            onChange={(event) => {
              setPage(0);
              setSort(event.target.value === "oldest" ? "oldest" : "newest");
            }}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </label>
      )}
      {status === "ready" && sync.prepared && papers.length === 0 && (
        <p role="status" className="rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">
          {search
            ? "No papers match your search."
            : grade
              ? `No saved Grade ${grade} papers yet.`
              : "Papers you generate in Exam Builder will appear here."}
        </p>
      )}
      {papers.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {papers.map((paper) => {
            const link = savedExamLink({ ...paper, grade: paper.grade ?? grade });
            const title = paper.title ?? `Unit ${paper.unit} Mock Exam`;
            return (
              <li key={paper.id}>
                <Link
                  {...link}
                  search={{ ...link.search, origin }}
                  aria-label={`Open paper: ${title}`}
                  className="flex items-center gap-3 px-3 py-2.5 text-sm transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{title}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      {!grade && link.search.grade && (
                        <span className="rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary">
                          Grade {link.search.grade}
                        </span>
                      )}
                      <time dateTime={paper.created_at}>
                        {paper.created_at &&
                          new Date(paper.created_at).toLocaleDateString(undefined, {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          })}
                      </time>
                    </p>
                  </div>
                  <span className="hidden text-xs font-medium text-primary sm:inline">Open</span>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {status === "loading" && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading saved papers…
        </p>
      )}
      {hasMore && status === "ready" && (
        <Button variant="outline" size="sm" onClick={() => setPage((value) => value + 1)}>
          Show more papers
        </Button>
      )}
    </>
  );
}
