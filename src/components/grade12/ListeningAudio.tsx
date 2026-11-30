import { ListeningTrackPlayer } from "@/components/grade11/Grade11AudioPlayer";
import { ShadowingModes } from "@/components/grade11/Grade11SpeakingPractice";
import type { Grade11SpeakingLine } from "@/data/grade11/speakingPractice";
import type { Grade11Caption } from "@/lib/grade11Captions";
import transcripts from "@/data/grade12/listeningCaptions.json";

const captions: Readonly<Record<string, { cues: Grade11Caption[] }>> = transcripts;

function listeningTrack(unit: number) {
  return { unit, src: `/audio/grade12/unit${unit}.mp3` };
}

const emptyCues: Grade11Caption[] = [];

export function Grade12ListeningAudio({ unit, reference }: { unit: number; reference?: boolean }) {
  const track = listeningTrack(unit);
  return (
    <ListeningTrackPlayer
      key={track.src}
      grade={12}
      track={track}
      reference={reference}
      cues={captions[unit]?.cues ?? emptyCues}
    />
  );
}

export function Grade12SpeakingFollowAlong({
  unit,
  textbookLines,
}: {
  unit: number;
  textbookLines: readonly Grade11SpeakingLine[];
}) {
  return (
    <ShadowingModes
      key={unit}
      unit={unit}
      grade={12}
      recording={{ src: listeningTrack(unit).src, cues: captions[unit]?.cues ?? emptyCues }}
      textbookLines={textbookLines}
    />
  );
}
