import type { ReactNode } from "react";

export function AudioQueueProgress({
  provider,
  completed,
  queued,
  running,
  failed,
  workDone,
  processing,
  currentClip,
  finalizationStage,
  stopping,
  children,
}: {
  provider: string;
  completed: number;
  queued: number;
  running: number;
  failed: number;
  workDone: number;
  processing: boolean;
  currentClip?: string;
  finalizationStage?: string;
  stopping?: boolean;
  children?: ReactNode;
}) {
  const left = queued + running + failed;
  const total = completed + left;
  if (!total) return null;
  const percent = left ? Math.min(99, Math.floor((workDone / total) * 100)) : 100;
  const active = processing || running > 0;
  let state = "Complete";
  if (stopping) state = "Stopping after current clip";
  else if (finalizationStage) state = finalizationStage;
  else if (active) state = "Processing";
  else if (failed) state = "Needs attention";
  else if (queued) state = "Waiting";

  return (
    <section
      aria-label={`${provider} generation queue`}
      className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-3 sm:gap-5 sm:p-4"
    >
      <div
        role="progressbar"
        aria-label="Audio generation progress"
        aria-valuenow={percent}
        aria-valuetext={`${percent} percent, ${completed} of ${total} clips complete`}
        className="relative grid size-[4.5rem] shrink-0 place-items-center"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 72 72"
          className="absolute inset-0 size-full -rotate-90"
        >
          <circle cx="36" cy="36" r="27" fill="none" strokeWidth="5" className="stroke-muted" />
          {percent > 0 && (
            <circle
              cx="36"
              cy="36"
              r="27"
              fill="none"
              pathLength="100"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray="100"
              strokeDashoffset={100 - percent}
              className="stroke-primary motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700"
            />
          )}
        </svg>
        {active && (
          <svg
            aria-hidden="true"
            viewBox="0 0 72 72"
            className="absolute inset-0 size-full motion-safe:animate-spin"
          >
            <circle
              cx="36"
              cy="36"
              r="33"
              fill="none"
              pathLength="100"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray="13 87"
              className="stroke-primary"
            />
          </svg>
        )}
        <span aria-hidden="true" className="text-sm font-bold tabular-nums">
          {percent}%
        </span>
      </div>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold">{provider} generation</h3>
        <p className="mt-1 text-sm">
          <strong>{completed}</strong> complete <span aria-hidden="true">·</span>{" "}
          <strong>{left}</strong> left
        </p>
        <p role="status" className="mt-1 text-xs text-muted-foreground">
          {state}
          {queued > 0 && ` · ${queued} queued`}
          {running > 0 && ` · ${running} running`}
          {failed > 0 && ` · ${failed} need attention`}
        </p>
        {currentClip && <p className="mt-1 text-xs text-muted-foreground">{currentClip}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2 sm:ml-auto">{children}</div>}
    </section>
  );
}
