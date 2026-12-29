// Row-to-contract mapping for the phone's task operations.
export const TASK_COLS =
  "id,title,status,task_type,estimated_minutes,scheduled_start,scheduled_end,task_date,outcome_id,started_at,actual_minutes,google_event_id,outcomes(title)" as const;

type Row = {
  id: string;
  title: string;
  status: string;
  task_type: string | null;
  estimated_minutes: number | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  task_date: string | null;
  outcome_id: string | null;
  started_at: string | null;
  actual_minutes: number | null;
  google_event_id: string | null;
  outcomes: { title: string } | { title: string }[] | null;
};

export function toTask(t: Row) {
  const goal = Array.isArray(t.outcomes) ? t.outcomes[0] : t.outcomes;
  return {
    id: t.id,
    title: t.title,
    status: t.status,
    kind: t.task_type,
    minutes: t.estimated_minutes,
    start: t.scheduled_start,
    end: t.scheduled_end,
    day: t.task_date,
    goalId: t.outcome_id,
    goalTitle: goal?.title ?? null,
    startedAt: t.started_at,
    spentMinutes: t.actual_minutes ?? 0,
    onGoogle: !!t.google_event_id,
  };
}
