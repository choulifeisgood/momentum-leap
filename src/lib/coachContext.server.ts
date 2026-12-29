// Server-only: gathers the real data a coach reply is grounded in.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { addDays, localDate, normalizeWorkHours, zonedToUtc, type Interval, type WorkHours } from "@/lib/schedule";
import { rankStarters, type PlaybookSnippet } from "@/lib/playbook";
import { calendarBusy, readCalendar, type CalendarRead } from "@/lib/calendar.server";

type Sb = SupabaseClient<Database>;

export type CtxTask = {
  id: string;
  title: string;
  status: string;
  estimated_minutes: number | null;
  task_date: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  outcome_id: string | null;
};

export type CoachContext = {
  now: number;
  tz: string;
  today: string;
  work: WorkHours;
  displayName: string | null;
  outcomes: Array<{ id: string; title: string; deadline: string | null; success_metric: string | null; priority: string }>;
  todayTasks: CtxTask[];
  missed: CtxTask[];
  checkin: { date: string; energy: number | null; stress: number | null; available_capacity: number | null; sleep_hours: number | null; main_commitment: string | null } | null;
  calendar: CalendarRead;
  busy: Interval[];
};

const TASK_COLS = "id,title,status,estimated_minutes,task_date,scheduled_start,scheduled_end,outcome_id";

export async function loadCoachContext(sb: Sb, userId: string, tz: string, opts: { calendar?: boolean } = {}): Promise<CoachContext> {
  const now = Date.now();
  const today = localDate(now, tz);
  const horizon = zonedToUtc(addDays(today, 8), "00:00", tz);

  const [profileRes, outcomesRes, todayRes, scheduledRes, overdueRes, checkinRes, calendar] = await Promise.all([
    sb.from("profiles").select("display_name,working_hours").eq("user_id", userId).maybeSingle(),
    sb.from("outcomes").select("id,title,deadline,success_metric,priority").eq("user_id", userId).is("deleted_at", null).eq("status", "active").order("created_at", { ascending: false }).limit(8),
    sb.from("tasks").select(TASK_COLS).eq("user_id", userId).is("deleted_at", null).eq("task_date", today).order("scheduled_start", { nullsFirst: false }).order("created_at").limit(60),
    sb.from("tasks").select(TASK_COLS).eq("user_id", userId).is("deleted_at", null).in("status", ["pending", "in_progress"]).not("scheduled_start", "is", null).gte("scheduled_end", new Date(now - 14 * 86_400_000).toISOString()).order("scheduled_start").limit(200),
    sb.from("tasks").select(TASK_COLS).eq("user_id", userId).is("deleted_at", null).in("status", ["pending", "in_progress"]).is("scheduled_start", null).lt("task_date", today).gte("task_date", addDays(today, -14)).order("task_date").limit(20),
    sb.from("checkins").select("date,energy,stress,available_capacity,sleep_hours,main_commitment").eq("user_id", userId).order("date", { ascending: false }).limit(1).maybeSingle(),
    opts.calendar === false ? Promise.resolve<CalendarRead>({ connected: false, ok: true, events: [] }) : readCalendar(userId, now, horizon),
  ]);

  const scheduled = (scheduledRes.data ?? []) as CtxTask[];
  const taskBusy: Interval[] = [];
  const missed: CtxTask[] = [];
  for (const t of scheduled) {
    const s = Date.parse(t.scheduled_start ?? "");
    const e = Date.parse(t.scheduled_end ?? "");
    if (!Number.isFinite(s) || !Number.isFinite(e)) continue;
    if (e < now) missed.push(t);
    else taskBusy.push({ start: s, end: e, label: t.title });
  }
  missed.push(...((overdueRes.data ?? []) as CtxTask[]));

  return {
    now,
    tz,
    today,
    work: normalizeWorkHours(profileRes.data?.working_hours),
    displayName: profileRes.data?.display_name ?? null,
    outcomes: outcomesRes.data ?? [],
    todayTasks: (todayRes.data ?? []) as CtxTask[],
    missed: missed.slice(0, 20),
    checkin: checkinRes.data ?? null,
    calendar,
    busy: [...calendarBusy(calendar), ...taskBusy],
  };
}

/** Top matching Playbook snippets for this user plus any relevant built-in starter. */
export async function matchPlaybook(sb: Sb, query: string, limit = 4): Promise<PlaybookSnippet[]> {
  const out: PlaybookSnippet[] = [];
  const { data, error } = await sb.rpc("match_playbook", { q: query.slice(0, 2000), max_results: limit });
  if (error) console.error("[playbook] match failed", error.message);
  for (const r of data ?? []) {
    out.push({ id: r.id, title: r.title, content: r.content, tags: r.tags ?? [], source: r.source, starter: false });
  }
  for (const s of rankStarters(query, 2)) {
    if (out.length >= limit) break;
    out.push(s);
  }
  return out.slice(0, limit);
}

export function excerpt(text: string, max = 220): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max).trimEnd()}…` : flat;
}
