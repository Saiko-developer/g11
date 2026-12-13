import { useEffect, useState } from "react";
import {
  learningList,
  subscribeLearning,
  type Kind,
  type LearningRecord,
} from "@/lib/offline-learning";

const empty: never[] = [];
export function useLearningRecords<T>(uid: string | undefined, kind: Kind) {
  const [state, setState] = useState<{
    uid: string;
    kind: Kind;
    records: LearningRecord<T>[];
    error: boolean;
  }>();
  useEffect(() => {
    if (!uid) return;
    let active = true;
    let read = 0;
    const refresh = () => {
      const version = ++read;
      void learningList<T>(uid, kind).then(
        (records) => {
          if (active && version === read) setState({ uid, kind, records, error: false });
        },
        () => {
          if (active && version === read)
            setState((previous) => ({
              uid,
              kind,
              records: previous?.uid === uid && previous.kind === kind ? previous.records : [],
              error: true,
            }));
        },
      );
    };
    const unsubscribe = subscribeLearning(refresh);
    refresh();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [uid, kind]);
  const owned = state?.uid === uid && state?.kind === kind ? state : undefined;
  return { records: owned?.records ?? empty, ready: !!owned, error: owned?.error ?? false };
}
