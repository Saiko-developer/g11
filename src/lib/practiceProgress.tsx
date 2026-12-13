import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/AuthGate";
import { putLearning } from "@/lib/offline-learning";
import { useLearningRecords } from "@/lib/use-learning";

type Attempt = { answer: string; correct: boolean };
export type PracticeAttempt = Attempt & {
  grade: number;
  unit: number;
  skill: string;
  question: string;
  scope: string;
};
type Ctx = {
  attempts: Record<string, Attempt>;
  save: (key: string, answer: string, correct: boolean) => void;
};
const PracticeProgressContext = createContext<Ctx | null>(null);
type Props = { unit: number; skill: string; grade?: number; scope?: string; children: ReactNode };

export function PracticeProgressProvider({
  unit,
  skill,
  grade = 10,
  scope = "textbook-v1",
  children,
}: Props) {
  const { account } = useAuth();
  const uid = account?.id;
  return (
    <AccountProgress
      key={JSON.stringify([uid, grade, unit, skill, scope])}
      uid={uid}
      unit={unit}
      skill={skill}
      grade={grade}
      scope={scope}
    >
      {children}
    </AccountProgress>
  );
}

function AccountProgress({
  uid,
  unit,
  skill,
  grade,
  scope,
  children,
}: Props & { uid?: string; grade: number; scope: string }) {
  const { records } = useLearningRecords<PracticeAttempt>(uid, "attempt");
  const [guest, setGuest] = useState<Record<string, Attempt>>({});
  const attempts = useMemo(() => {
    const owned = Object.fromEntries(
      records
        .map(({ data }) => data)
        .filter(
          (data) =>
            data.grade === grade &&
            data.unit === unit &&
            data.skill === skill &&
            data.scope === scope,
        )
        .map((data) => [data.question, data]),
    );
    return new Proxy(uid ? owned : guest, {
      get(target, key) {
        return typeof key === "string" ? target[key.slice(0, 500)] : Reflect.get(target, key);
      },
    });
  }, [records, grade, unit, skill, scope, uid, guest]);
  const save = useCallback(
    (key: string, answer: string, correct: boolean) => {
      const question = key.slice(0, 500);
      if (!uid) {
        setGuest((previous) => ({ ...previous, [question]: { answer, correct } }));
        return;
      }
      const id = JSON.stringify([grade, unit, skill, scope, question]);
      void putLearning(
        uid,
        "attempt",
        id,
        { grade, unit, skill, scope, question, answer: answer.slice(0, 16000), correct },
        true,
      ).catch(() => toast.error("Browser storage could not save this attempt."));
    },
    [uid, grade, unit, skill, scope],
  );
  return (
    <PracticeProgressContext.Provider value={{ attempts, save }}>
      {children}
    </PracticeProgressContext.Provider>
  );
}

export function usePracticeProgress() {
  return useContext(PracticeProgressContext);
}
