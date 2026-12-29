/** Pure tracking math; paused time is never counted as work. */
export function trackingPatch(task: { started_at: string | null; actual_minutes: number | null }, action: "start" | "pause" | "finish", now: number) {
  const iso = new Date(now).toISOString();
  const began = Date.parse(task.started_at ?? "");
  const ran = Number.isFinite(began) ? Math.max(0, Math.round((now - began) / 60_000)) : 0;
  const spent = (task.actual_minutes ?? 0) + ran;
  return action === "start"
    ? { status: "in_progress", started_at: iso, completed_at: null }
    : action === "pause"
      ? { status: "in_progress", started_at: null, actual_minutes: spent }
      : { status: "done", started_at: null, actual_minutes: spent, completed_at: iso };
}
