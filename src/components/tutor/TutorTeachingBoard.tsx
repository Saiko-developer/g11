import { AudioLines, BookOpenText, Quote } from "lucide-react";
import { MessageResponse } from "@/components/ai-elements/message";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { TeachingScene } from "@/lib/tutor/adaptive";

export function TutorTeachingBoard({
  scenes,
  visibleThrough,
  activeScene,
  playing,
  examples,
}: {
  scenes: TeachingScene[];
  visibleThrough: number;
  activeScene?: number;
  playing: boolean;
  examples?: string[];
}) {
  const { t } = useI18n();
  const visible = scenes.slice(0, visibleThrough + 1);
  const activeIndex = activeScene ?? visibleThrough;
  if (!visible.some((scene) => scene.board) && !examples?.length) return null;

  return (
    <section aria-label={t("tutor.support")} className="grid min-w-0 gap-3">
      <h2 className="flex items-center gap-2 pl-1 text-sm font-semibold text-primary">
        <BookOpenText aria-hidden="true" className="size-4" />
        {t("tutor.support")}
      </h2>
      {visible.map((scene, index) => {
        const isCurrent = index === activeScene;
        const isLive = isCurrent && playing;
        const sentences = index === activeIndex ? examples : undefined;
        if (!scene.board && !sentences?.length) return null;

        return (
          <article
            key={index}
            aria-current={isCurrent ? "step" : undefined}
            className={cn(
              "relative min-w-0 overflow-hidden rounded-2xl border bg-card motion-safe:transition-colors motion-safe:duration-300",
              isCurrent
                ? "border-primary/45 shadow-[0_10px_28px_-22px_var(--primary)] ring-1 ring-primary/15"
                : "border-border/85 shadow-sm",
            )}
          >
            {isCurrent && (
              <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-primary" />
            )}
            <div className="grid gap-4 px-4 py-4 sm:gap-5 sm:px-7 sm:py-6">
              {isLive && (
                <div className="flex w-fit items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                  <span className="relative grid size-2 place-items-center" aria-hidden="true">
                    <span className="absolute size-full rounded-full bg-primary/50 motion-safe:animate-ping" />
                    <span className="relative size-1.5 rounded-full bg-primary" />
                  </span>
                  {t("tutor.explainingNow")}
                </div>
              )}
              {scene.board && (
                <div
                  className={cn(
                    "min-w-0 max-w-[78ch] break-words text-sm leading-relaxed sm:text-[0.98rem]",
                    "[&_h1]:text-xl [&_h2]:text-lg [&_h3]:text-base [&_li]:my-1 [&_ul]:my-2",
                    isCurrent && "[&_strong]:text-primary",
                  )}
                >
                  <MessageResponse>{scene.board}</MessageResponse>
                </div>
              )}
              {!!sentences?.length && (
                <div className="min-w-0 rounded-xl border border-accent/40 bg-secondary/65 px-3 py-3 sm:px-4">
                  <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold text-foreground">
                    <Quote aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
                    {t("tutor.exampleSentences")}
                  </h3>
                  <ul className="space-y-1.5 text-sm font-medium leading-relaxed sm:text-base">
                    {sentences.map((sentence) => (
                      <li key={sentence} lang="en" className="flex items-start gap-2.5 break-words">
                        <AudioLines
                          aria-hidden="true"
                          className="mt-1 size-3.5 shrink-0 text-primary"
                        />
                        <span className="min-w-0">{sentence}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}
