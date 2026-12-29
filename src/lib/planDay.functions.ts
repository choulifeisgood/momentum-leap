import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { addDays, checkSlot, localDate, localTime, safeTz, type Interval } from "@/lib/schedule";
import { parsePlanText, planDay, type PlanKind } from "@/lib/planDay";
import { loadCoachContext } from "@/lib/coachContext.server";

const Tz = z.string().min(1).max(64);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type PlanPreviewItem = {
  key: string;
  title: string;
  kind: PlanKind;
  minutes: number;
  priority: 1 | 2 | 3;
  fixed: boolean;
  deadline: string | null;
  startIso: string | null;
  endIso: string | null;
  label: string | null;
  status: "placed" | "conflict" | "unfit";
  reason: string | null;
};
export type PlanPreview = {
  date: string;
  tz: string;
  work: { start: string; end: string };
  items: PlanPreviewItem[];
  calendarConnected: boolean;
  calendarUnchecked: boolean;
  calendarEvents: number;
  plannedBlocks: number;
  goals: Array<{ id: string; title: string }>;
};

function clampDate(date: string, today: string) {
  return DATE.test(date) && date >= today && date <= addDays(today, 7) ? date : today;
}

/** Read-only: parses the text and places it against real availability. Saves nothing. */
export const previewDayPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ text: z.string().min(1).max(6000), date: z.string().max(10), tz: Tz }).parse(i))
  .handler(async ({ data, context }): Promise<PlanPreview> => {
    const tz = safeTz(data.tz);
    const ctx = await loadCoachContext(context.supabase, context.userId, tz);
    const date = clampDate(data.date, ctx.today);
    const planned = planDay(parsePlanText(data.text, ctx.work), { busy: ctx.busy, now: ctx.now, tz, work: ctx.work, date });
    const iso = (ms: number | null) => (ms != null ? new Date(ms).toISOString() : null);
    return {
      date,
      tz,
      work: ctx.work,
      calendarConnected: ctx.calendar.connected,
      calendarUnchecked: ctx.calendar.connected && !ctx.calendar.ok,
      calendarEvents: ctx.calendar.events.filter((e) => !e.allDay && localDate(e.start, tz) === date).length,
      plannedBlocks: ctx.busy.length - ctx.calendar.events.filter((e) => !e.allDay).length,
      goals: ctx.outcomes.map((o) => ({ id: o.id, title: o.title })),
      items: planned.map((p) => ({
        key: p.key,
        title: p.title,
        kind: p.kind,
        minutes: p.minutes,
        priority: p.priority,
        fixed: !!p.fixedStart,
        deadline: p.deadline ?? null,
        startIso: iso(p.start),
        endIso: iso(p.end),
        label: p.start != null && p.end != null ? `${localTime(p.start, tz)}–${localTime(p.end, tz)}` : null,
        status: p.status,
        reason: p.reason ?? null,
      })),
    };
  });

export type PlanConfirm = {
  saved: Array<{ key: string; taskId: string; title: string; startIso: string; endIso: string }>;
  rejected: Array<{ key: string; title: string; reason: string }>;
  /** true when this exact plan had already been saved and nothing new was written */
  repeated: boolean;
  calendarUnchecked: boolean;
};

const TYPE: Record<PlanKind, string> = { task: "deep", meeting: "meeting", break: "break" };

/** The only place a day plan is written: availability is checked again, then everything is saved in one batch. */
export const confirmDayPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        batchId: z.string().uuid(),
        tz: Tz,
        goalId: z.string().uuid().nullable(),
        items: z
          .array(
            z.object({
              key: z.string().regex(/^\d{1,3}$/),
              title: z.string().trim().min(1).max(200),
              minutes: z.number().int().min(5).max(480),
              startIso: z.string().max(40),
              kind: z.enum(["task", "meeting", "break"]),
            }),
          )
          .min(1)
          .max(30),
      })
      .parse(i),
  )
  .handler(async ({ data, context }): Promise<PlanConfirm> => {
    const sb = context.supabase;
    const userId = context.userId;
    const tz = safeTz(data.tz);
    const prefix = `plan:${data.batchId}:`;

    const [ctx, existingRes, goalRes] = await Promise.all([
      loadCoachContext(sb, userId, tz),
      sb.from("tasks").select("id,title,source_key,scheduled_start,scheduled_end").eq("user_id", userId).like("source_key", `${prefix}%`).limit(60),
      data.goalId ? sb.from("outcomes").select("id").eq("id", data.goalId).is("deleted_at", null).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const goalId = goalRes.data?.id ?? null;
    const existing = new Map((existingRes.data ?? []).map((t) => [t.source_key ?? "", t]));

    // Blocks this same plan already saved are not conflicts with themselves.
    const own = new Set((existingRes.data ?? []).map((t) => `${Date.parse(t.scheduled_start ?? "")}`));
    const busy: Interval[] = ctx.busy.filter((b) => !(own.has(String(b.start)) && [...existing.values()].some((t) => t.title === b.label)));

    const saved: PlanConfirm["saved"] = [];
    const rejected: PlanConfirm["rejected"] = [];
    const rows: Array<Record<string, unknown> & { source_key: string }> = [];
    const now = Date.now();

    for (const item of [...data.items].sort((a, b) => a.startIso.localeCompare(b.startIso))) {
      const key = `${prefix}${item.key}`;
      const prior = existing.get(key);
      if (prior?.scheduled_start && prior.scheduled_end) {
        saved.push({ key: item.key, taskId: prior.id, title: prior.title, startIso: prior.scheduled_start, endIso: prior.scheduled_end });
        continue;
      }
      const start = Date.parse(item.startIso);
      if (!Number.isFinite(start)) {
        rejected.push({ key: item.key, title: item.title, reason: "The time isn't valid." });
        continue;
      }
      const end = start + item.minutes * 60_000;
      const check = checkSlot(start, end, busy, now);
      if (!check.ok) {
        rejected.push({
          key: item.key,
          title: item.title,
          reason: check.reason === "past" ? "That time has passed since the preview." : `Now overlaps ${check.with ? `“${check.with}”` : "another commitment"}.`,
        });
        continue;
      }
      busy.push({ start, end, label: item.title });
      rows.push({
        user_id: userId,
        title: item.title,
        estimated_minutes: item.minutes,
        status: "pending",
        task_type: TYPE[item.kind],
        outcome_id: item.kind === "task" ? goalId : null,
        source_key: key,
        scheduled_start: new Date(start).toISOString(),
        scheduled_end: new Date(end).toISOString(),
        planned_time: `${localTime(start, tz)}–${localTime(end, tz)}`,
        task_date: localDate(start, tz),
      });
    }

    if (rows.length > 0) {
      const ins = await sb.from("tasks").insert(rows as never).select("id,title,source_key,scheduled_start,scheduled_end");
      let written = ins.data ?? [];
      if (ins.error) {
        // A second click or a retry got there first: read back what that one saved instead of saving again.
        if (ins.error.code !== "23505") throw new Error("Could not save the plan. Nothing was saved.");
        const again = await sb.from("tasks").select("id,title,source_key,scheduled_start,scheduled_end").eq("user_id", userId).like("source_key", `${prefix}%`).limit(60);
        written = (again.data ?? []).filter((t) => rows.some((r) => r.source_key === t.source_key));
      }
      for (const t of written) {
        if (t.scheduled_start && t.scheduled_end) saved.push({ key: (t.source_key ?? "").slice(prefix.length), taskId: t.id, title: t.title, startIso: t.scheduled_start, endIso: t.scheduled_end });
      }
    }

    return { saved, rejected, repeated: rows.length === 0 && saved.length > 0, calendarUnchecked: ctx.calendar.connected && !ctx.calendar.ok };
  });
