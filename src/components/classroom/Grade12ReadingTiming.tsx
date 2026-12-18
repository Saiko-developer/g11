import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { grade12Unit1Lessons } from "@/data/classroom/grade12-unit1";
import {
  activeReadingCue,
  readingCueSentences,
  validReadingTimes,
  type ReadingTiming,
} from "@/lib/classroom/reading-cues";
import type { Grade12BoardSupport } from "@/lib/classroom/grade12-board";
import { ReadingWhiteboard } from "./ReadingWhiteboard";

const milliseconds = (seconds: number) => Math.round(seconds * 1000) / 1000;

export function Grade12ReadingTiming({
  timing,
  support,
  id,
  narrationHash,
  order,
  text,
  url,
}: {
  timing: ReadingTiming;
  support?: Grade12BoardSupport | null;
  id: string;
  narrationHash: string;
  order: number;
  text: string;
  url: string;
}) {
  const [open, setOpen] = useState(false);
  const [times, setTimes] = useState(
    () =>
      timing.draft ?? timing.approved ?? timing.cues.map((_, index) => (index === 0 ? 0 : null)),
  );
  const [published, setPublished] = useState(Boolean(timing.approved));
  const [selected, setSelected] = useState(() => Math.max(0, times.indexOf(null)));
  const [seconds, setSeconds] = useState(0);
  const [duration, setDuration] = useState(timing.duration);
  const [source, setSource] = useState("");
  const [mediaReady, setMediaReady] = useState(false);
  const [previewSelected, setPreviewSelected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let objectUrl = "";
    setSource("");
    setMediaReady(false);
    void fetch(`/api/audio-manager?version=${encodeURIComponent(timing.versionId)}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Could not load the approved MP3. Reopen this clip to retry.");
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, timing.versionId]);

  const activeCue = activeReadingCue(
    timing.cues.map((cue, index) => ({ ...cue, startSeconds: times[index] })),
    seconds,
  );
  const marked = times.filter((time) => time !== null).length;
  const updateTime = (value: number | null, autoNext = false) => {
    const updated = times.map((time, index) => (index === selected ? value : time));
    setTimes(updated);
    setMessage("");
    setError("");
    if (autoNext) {
      const next = updated.indexOf(null, selected + 1);
      const remaining = next < 0 ? updated.indexOf(null) : next;
      if (remaining >= 0) setSelected(remaining);
      setPreviewSelected(false);
    }
  };
  async function save(approve: boolean) {
    if (!validReadingTimes(times, timing.cues.length, duration, approve)) {
      setError(
        "Enter times in narration order within the recording. Complete every cue before approval.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: approve ? "approve-timing" : "save-timing",
          clip: id,
          narrationHash,
          versionId: timing.versionId,
          cueVersion: timing.cueVersion,
          times,
        }),
      });
      if (!response.ok) throw Error((await response.json()).error);
      if (approve) setPublished(true);
      setMessage(
        approve ? "Whiteboard timing approved for this recording." : "Timing draft saved.",
      );
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save timing.");
    } finally {
      setBusy(false);
    }
  }

  const cue = timing.cues[selected];
  const time = times[selected];
  return (
    <details
      className="min-w-0 space-y-3 rounded-lg border p-3"
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
        setError("");
        setSeconds(0);
      }}
    >
      <summary className="cursor-pointer">
        Clip {order} · {timing.cues[0].title} · {published ? "Timing approved" : "Timing review"} ·{" "}
        {marked} of {times.length} marked
      </summary>
      {open && (
        <>
          {source ? (
            <audio
              ref={audio}
              controls
              className="w-full"
              src={source}
              onLoadedMetadata={(event) => {
                const actual = event.currentTarget.duration;
                if (Number.isFinite(actual) && actual > 0) {
                  setDuration(Math.min(timing.duration, actual));
                  setMediaReady(true);
                }
              }}
              onError={() => {
                setMediaReady(false);
                setError("The browser could not play the approved MP3.");
              }}
              onTimeUpdate={(event) => setSeconds(event.currentTarget.currentTime)}
              onSeeked={(event) => setSeconds(event.currentTarget.currentTime)}
              onPlay={() => setPreviewSelected(false)}
            />
          ) : (
            <p className="text-sm text-muted-foreground">Loading approved recording…</p>
          )}
          <div className="grid min-w-0 gap-2">
            <label className="text-sm">
              Teaching cue
              <select
                className="mt-1 block w-full rounded border bg-background p-2"
                value={selected}
                onChange={(event) => {
                  setSelected(Number(event.target.value));
                  setPreviewSelected(true);
                }}
              >
                {timing.cues.map((item, index) => (
                  <option key={item.id} value={index}>
                    {index + 1}. {item.stage} · {item.title} ·{" "}
                    {times[index] === null ? "Unmarked" : `${times[index]} s`}
                  </option>
                ))}
              </select>
            </label>
            {readingCueSentences(cue).map((item) => (
              <p key={item.id} lang="en" className="text-sm">
                {item.english}
              </p>
            ))}
            <p className="text-sm">
              <strong>Narration anchor</strong>
              <br />
              {cue.anchor}
            </p>
            {cue.reviewFlag && <p className="text-sm font-medium">{cue.reviewFlag}</p>}
            <label className="text-sm">
              Display time in seconds
              <input
                className="mt-1 block w-32 rounded border bg-background p-2"
                type="number"
                min={0}
                step="0.001"
                value={time ?? ""}
                disabled={selected === 0 || busy}
                onChange={(event) =>
                  updateTime(event.target.value === "" ? null : event.target.valueAsNumber)
                }
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={!mediaReady || selected === 0 || busy}
                onClick={() => {
                  if (audio.current) updateTime(milliseconds(audio.current.currentTime), true);
                }}
              >
                Set Current Time
              </Button>
              {[-0.5, 0.5].map((delta) => (
                <Button
                  key={delta}
                  size="sm"
                  variant="outline"
                  disabled={selected === 0 || time === null || busy}
                  onClick={() => {
                    if (time !== null) updateTime(milliseconds(Math.max(0, time + delta)));
                  }}
                >
                  {delta < 0 ? "−0.5 s" : "+0.5 s"}
                </Button>
              ))}
              <Button
                size="sm"
                variant="outline"
                disabled={!mediaReady || time === null}
                onClick={() => {
                  if (audio.current && time !== null) {
                    setPreviewSelected(false);
                    audio.current.currentTime = time;
                  }
                }}
              >
                Seek to cue
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={selected === 0 || time === null || busy}
                onClick={() => updateTime(null)}
              >
                Reset cue
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPreviewSelected(!previewSelected)}
              >
                {previewSelected ? "Follow audio" : "Preview selected cue"}
              </Button>
            </div>
          </div>
          <ReadingWhiteboard
            lesson={grade12Unit1Lessons.reading}
            cursor={0}
            completed={marked}
            total={times.length}
            transcript={text}
            support={support ?? undefined}
            readingCue={previewSelected ? cue : (activeCue ?? timing.cues[0])}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void save(false)}>
              Save Draft
            </Button>
            <Button
              disabled={busy || marked !== times.length || !mediaReady}
              onClick={() => void save(true)}
            >
              Save and Approve
            </Button>
          </div>
          {message && <p role="status">{message}</p>}
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </details>
  );
}
