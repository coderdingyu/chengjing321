import { useEffect, useRef, useState } from "react";
import { api } from "../api";
export type AnswerJob<T> = {
  id: string;
  subjectId: string;
  status: string;
  error?: string;
  result?: T;
};
/** FR-SIM-03: refresh-safe polling of persisted work; retries preserve the submitted answer. */
export function useAnswerJob<T>(
  subjectId: string | undefined,
  onComplete: (result: T) => void,
) {
  const [job, setJob] = useState<AnswerJob<T> | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const complete = useRef(onComplete);
  complete.current = onComplete;
  useEffect(() => {
    let cancelled = false;
    setJob(null);
    if (subjectId)
      api<AnswerJob<T>[]>(
        `/coach/jobs?subjectId=${encodeURIComponent(subjectId)}`,
      )
        .then((rows) => {
          if (!cancelled)
            setJob(
              rows[0] &&
                ["QUEUED", "RUNNING", "FAILED"].includes(rows[0].status)
                ? rows[0]
                : null,
            );
        })
        .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [subjectId]);
  useEffect(() => {
    if (!job || !["QUEUED", "RUNNING"].includes(job.status)) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await api<AnswerJob<T>>(`/coach/jobs/${job.id}`);
        if (cancelled) return;
        setError("");
        setJob(next);
        if (next.status === "COMPLETED" && next.result) {
          complete.current(next.result);
          setJob(null);
        } else if (["QUEUED", "RUNNING"].includes(next.status))
          timer = setTimeout(poll, 1600);
      } catch (e) {
        if (!cancelled) {
          setError((e as Error).message + "，正在尝试恢复连接");
          timer = setTimeout(poll, 4000);
        }
      }
    };
    timer = setTimeout(poll, 800);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [job?.id, job?.status]);
  async function submit(kind: "SIMULATION" | "PRACTICE", body: unknown) {
    setSubmitting(true);
    setError("");
    try {
      const path =
        kind === "SIMULATION"
          ? `/coach/simulations/${subjectId}/answers`
          : `/coach/practices/${subjectId}/answer-jobs`;
      const next = await api<AnswerJob<T>>(path, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setJob(next);
      if (next.status === "COMPLETED" && next.result) {
        complete.current(next.result);
        setJob(null);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }
  async function retry() {
    if (!job) return;
    setSubmitting(true);
    try {
      setJob(await api(`/coach/jobs/${job.id}/retry`, { method: "POST" }));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }
  return {
    job,
    error,
    submit,
    retry,
    clear: () => setJob(null),
    busy: submitting || (!!job && ["QUEUED", "RUNNING"].includes(job.status)),
  };
}
