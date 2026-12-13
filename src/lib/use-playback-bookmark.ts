import { useEffect, useState, type RefObject } from "react";
import { useAuth } from "@/components/AuthGate";
import { getLearning, putLearning } from "@/lib/offline-learning";

export function usePlaybackBookmark(ref: RefObject<HTMLAudioElement | null>, source: string) {
  const uid = useAuth().account?.id;
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    setAvailable(false);
    if (!("caches" in window)) return;
    const peek = () => {
      const worker = navigator.serviceWorker?.controller;
      if (!worker) return;
      const channel = new MessageChannel();
      const timeout = setTimeout(() => channel.port1.close(), 1500);
      channel.port1.onmessage = ({ data }) => {
        clearTimeout(timeout);
        channel.port1.close();
        setAvailable(data === true);
      };
      worker.postMessage({ type: "academy-audio-status", source }, [channel.port2]);
    };
    const audio = ref.current;
    peek();
    audio?.addEventListener("canplay", peek);
    navigator.serviceWorker?.addEventListener("controllerchange", peek);
    return () => {
      audio?.removeEventListener("canplay", peek);
      navigator.serviceWorker?.removeEventListener("controllerchange", peek);
    };
  }, [ref, source]);

  useEffect(() => {
    const audio = ref.current;
    if (!uid || !audio) return;
    const id = "audio-position:" + source;
    let live = true;
    let interacted = false;
    let lastSaved = 0;
    const restore = () => {
      void Promise.all([
        getLearning<number>(uid, "snapshot", id),
        getLearning<{ value: number }>(uid, "activity", id),
      ])
        .then(([position, progress]) => {
          if (!live || interacted || !audio.paused) return;
          const time = position ?? (progress?.value ?? 0) * audio.duration;
          if (Number.isFinite(time) && time > 0 && time < audio.duration - 1)
            audio.currentTime = time;
        })
        .catch(() => {});
    };
    const save = () => {
      if (!interacted || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
      const position = Math.floor(audio.currentTime);
      void putLearning(uid, "snapshot", id, position).catch(() => {});
      if (position > 0) {
        void putLearning(
          uid,
          "activity",
          id,
          { value: Math.min(1, position / audio.duration) },
          true,
        ).catch(() => {});
      }
    };
    const playing = () => {
      interacted = true;
    };
    const tick = () => {
      if (Date.now() - lastSaved < 15000 || audio.paused) return;
      lastSaved = Date.now();
      save();
    };
    if (audio.readyState >= 1) restore();
    audio.addEventListener("loadedmetadata", restore);
    audio.addEventListener("play", playing);
    audio.addEventListener("pause", save);
    audio.addEventListener("timeupdate", tick);
    window.addEventListener("pagehide", save);
    return () => {
      live = false;
      save();
      window.removeEventListener("pagehide", save);
      audio.removeEventListener("loadedmetadata", restore);
      audio.removeEventListener("play", playing);
      audio.removeEventListener("pause", save);
      audio.removeEventListener("timeupdate", tick);
    };
  }, [ref, source, uid]);
  return available;
}
