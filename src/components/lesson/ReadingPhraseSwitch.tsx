import { Fragment, useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { ReadingGroup, ReadingPhrase } from "@/data/reading/phrase-types";

function AnnotatedReadingPhrase({ en, my, pronunciation }: ReadingPhrase) {
  const wordEnd = pronunciation ? en.indexOf(pronunciation.word) + pronunciation.word.length : 0;

  return (
    <span className="inline-grid max-w-full align-bottom gap-y-0.5 py-1">
      <strong lang="en" className="row-start-2 min-w-0 wrap-anywhere font-semibold text-foreground">
        {pronunciation ? (
          <>
            {en.slice(0, wordEnd)}{" "}
            <span lang="my" className="text-xs font-medium text-rose-800 dark:text-rose-300">
              {pronunciation.my}
            </span>
            {en.slice(wordEnd)}
          </>
        ) : (
          en
        )}
      </strong>
      <span
        lang="my"
        className="row-start-1 min-w-0 wrap-anywhere text-xs leading-relaxed text-sky-800 dark:text-sky-300"
      >
        {my}
      </span>
    </span>
  );
}

export function ReadingPhraseSwitch({
  groups,
  children,
  controls,
}: {
  groups?: readonly ReadingGroup[];
  children: ReactNode;
  controls?: ReactNode;
}) {
  const [shown, setShown] = useState(false);
  const panelId = useId();
  if (!groups?.length) return <>{children}</>;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {controls}
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={shown}
          aria-controls={panelId}
          className="min-h-8 rounded-md px-2.5 text-xs aria-expanded:border-primary/40 aria-expanded:bg-primary/10 aria-expanded:text-primary"
          onClick={() => setShown((value) => !value)}
        >
          Phrase by Phrase
        </Button>
      </div>
      {!shown && children}
      <div id={panelId} hidden={!shown}>
        {shown && (
          <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
            {groups.map((group, groupIndex) => (
              <p key={groupIndex} className="text-[15px] leading-relaxed">
                {group.flat().map((phrase, index) => (
                  <Fragment key={index}>
                    {index > 0 && " "}
                    <AnnotatedReadingPhrase {...phrase} />
                  </Fragment>
                ))}
              </p>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
