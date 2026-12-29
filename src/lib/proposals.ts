// Turns raw suggestions (from the model or the offline rules) into safe,
// conflict-checked proposal cards. Pure: nothing here writes to the database.
import type { Proposal } from "@/lib/coachTypes";
import { addDays, localTime, placeBlocks, type Interval, type WorkHours } from "@/lib/schedule";

export type RawProposal = {
  type: "goal" | "task";
  title: string;
  why?: string;
  minutes?: number;
  /** ask for a timed block even without a preferred start */
  timed?: boolean;
  preferredStart?: number | null;
  date?: string;
  deadline?: string;
  success_metric?: string;
  /** index of a goal card in the same list */
  goal_index?: number;
  task_id?: string;
  outcome_id?: string;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const clean = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");

export function buildProposals(
  raw: RawProposal[],
  env: { busy: Interval[]; now: number; tz: string; work: WorkHours; today: string; taskIds: Set<string>; outcomeIds: Set<string> },
  newId: () => string,
): Proposal[] {
  const list = raw.filter((r) => clean(r.title, 200).length > 0).slice(0, 8);
  const ids = list.map(() => newId());

  const timedIdx = list.map((r, i) => (r.type === "task" && (r.timed || r.preferredStart != null) ? i : -1)).filter((i) => i >= 0);
  const placed = placeBlocks({
    items: timedIdx.map((i) => ({
      id: String(i),
      minutes: clampMinutes(list[i]?.minutes),
      preferredStart: list[i]?.preferredStart ?? null,
    })),
    busy: env.busy,
    now: env.now,
    tz: env.tz,
    work: env.work,
  });
  const placedBy = new Map(placed.map((p) => [Number(p.id), p]));

  return list.map((r, i): Proposal => {
    const id = ids[i] ?? newId();
    const why = clean(r.why, 400);
    if (r.type === "goal") {
      const p: Proposal = { id, type: "goal", title: clean(r.title, 200), status: "proposed" };
      if (why) p.why = why;
      if (r.deadline && DATE.test(r.deadline) && r.deadline >= env.today) p.deadline = r.deadline;
      const metric = clean(r.success_metric, 300);
      if (metric) p.success_metric = metric;
      return p;
    }
    const p: Proposal = { id, type: "task", title: clean(r.title, 200), minutes: clampMinutes(r.minutes), status: "proposed" };
    if (why) p.why = why;
    if (r.task_id && env.taskIds.has(r.task_id)) p.task_id = r.task_id;
    if (r.outcome_id && env.outcomeIds.has(r.outcome_id)) p.outcome_id = r.outcome_id;
    if (r.goal_index != null && list[r.goal_index]?.type === "goal") {
      const ref = ids[r.goal_index];
      if (ref) p.goal_ref = ref;
    }
    const slot = placedBy.get(i);
    if (slot) {
      if (slot.start != null) {
        p.start = new Date(slot.start).toISOString();
        if (slot.moved && r.preferredStart != null) {
          p.note =
            r.preferredStart < env.now
              ? `That time has passed, so this is the next free slot (${localTime(slot.start, env.tz)}).`
              : `${localTime(r.preferredStart, env.tz)} is taken, so this is the next free slot (${localTime(slot.start, env.tz)}).`;
        }
      } else {
        p.note = "No free slot in working hours this week — pick a time yourself.";
      }
    }
    if (!p.start) {
      p.date = r.date && DATE.test(r.date) && r.date >= env.today && r.date <= addDays(env.today, 365) ? r.date : env.today;
    }
    return p;
  });
}

export function clampMinutes(n: unknown): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v) || v <= 0) return 30;
  return Math.min(480, Math.max(5, v));
}

export function titleFrom(message: string): string {
  const flat = message.replace(/\s+/g, " ").trim();
  if (flat.length <= 48) return flat || "New chat";
  const cut = flat.slice(0, 48);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > 24 ? cut.slice(0, sp) : cut).trimEnd()}…`;
}
