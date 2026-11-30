import { ListeningTrackPlayer } from "@/components/grade11/Grade11AudioPlayer";
import { ShadowingModes } from "@/components/grade11/Grade11SpeakingPractice";
import type { Grade11SpeakingLine } from "@/data/grade11/speakingPractice";
import type { Grade11Caption } from "@/lib/grade11Captions";
import transcripts from "@/data/grade12/listeningCaptions.json";

const captions: Readonly<Record<string, { audioSha256: string; cues: Grade11Caption[] }>> =
  transcripts;

function listeningTrack(unit: number) {
  // Include the recording digest so cached copies of an older encoding cannot be replayed.
  const version = captions[unit]?.audioSha256.slice(0, 12);
  return { unit, src: `/audio/grade12/unit${unit}.mp3${version ? `?v=${version}` : ""}` };
}

const emptyCues: Grade11Caption[] = [];

export function Grade12ListeningAudio({ unit, reference }: { unit: number; reference?: boolean }) {
  const track = listeningTrack(unit);
  return (
    <ListeningTrackPlayer
      key={track.src}
      grade={12}
      playThrough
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
