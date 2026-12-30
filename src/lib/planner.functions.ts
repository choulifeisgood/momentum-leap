import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { aiAccess, aiJSON } from "@/lib/ai.server";
import { loadCoachContext } from "@/lib/coachContext.server";
import { localDate, localTime, placeBlocks, safeTz } from "@/lib/schedule";

// Returns null when the AI model is unavailable; every caller then uses a
// deterministic fallback and marks the result as offline.
const chatJSON = async (sb: unknown, system: string, user: string) => aiJSON({ access: await aiAccess(sb), system, user });

function isoDaysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// 1. AI Planner / Strategist — orders today's work against real capacity
// ---------------------------------------------------------------------------

export type PlanBlock = {
  time: string;
  task: string;
  minutes: number;
  why: string;
};

export type DayPlan = {
  headline: string;
  capacity_read: string;
  blocks: PlanBlock[];
  cut_list: string[];
  risk: string;
  offline: boolean;
};

export const generateDayPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ tz: z.string().max(64) }).parse(i))
  .handler(async ({ data, context }): Promise<DayPlan> => {
    const { supabase, userId } = context;
    const tz = safeTz(data.tz);
    const today = localDate(Date.now(), tz);

    const [tasksRes, outcomesRes, checkinRes, profileRes] = await Promise.all([
      supabase.from("tasks").select("title,estimated_minutes,energy_required,task_type,status,planned_time,outcome_id")
        .eq("user_id", userId).is("deleted_at", null).eq("task_date", today),
      supabase.from("outcomes").select("id,title,priority,deadline,success_metric")
        .eq("user_id", userId).is("deleted_at", null).eq("status", "active"),
      supabase.from("checkins").select("*").eq("user_id", userId).eq("date", today).maybeSingle(),
      supabase.from("profiles").select("role,profession,work_style,working_hours,preferred_focus_windows,tone")
        .eq("user_id", userId).maybeSingle(),
    ]);

    // Real commitments from Google Calendar, when the user has connected it.
    let calendar: unknown[] = [];
    try {
      const { getConnectionKeyForUser } = await import("@/lib/appUserConnections.server");
      const key = await getConnectionKeyForUser(userId, "google_calendar");
      if (key) {
        const start = new Date(); start.setHours(0, 0, 0, 0);
        const end = new Date(start); end.setDate(end.getDate() + 1);
        const { callAsAppUser } = await import("@/integrations/lovable/appUserConnector");
        const res = await callAsAppUser({
          gatewayBaseUrl: "https://connector-gateway.lovable.dev",
          connectionAPIKey: key,
          connectorId: "google_calendar",
          path: `/calendar/v3/calendars/primary/events?${new URLSearchParams({
            timeMin: start.toISOString(), timeMax: end.toISOString(),
            singleEvents: "true", orderBy: "startTime", maxResults: "50",
          }).toString()}`,
        });
        if (res.ok) {
          const json = (await res.json()) as { items?: any[] };
          calendar = (json.items ?? []).map((e) => ({
            summary: e.summary ?? "(busy)",
            start: e.start?.dateTime ?? e.start?.date,
            end: e.end?.dateTime ?? e.end?.date,
          }));
        }
      }
    } catch {
      // calendar is optional context — never block the plan on it
    }

    const payload = {
      today,
      tasks: tasksRes.data ?? [],
      outcomes: outcomesRes.data ?? [],
      checkin: checkinRes.data ?? null,
      profile: profileRes.data ?? null,
      calendar,
    };

    const parsed = await chatJSON(supabase, 
      `You are a high-performance execution strategist. Given today's tasks, active strategic outcomes, the user's check-in (energy, stress, sleep, available capacity) and their profile, produce a realistic sequenced day plan.
Rules: schedule around the calendar events given (never double-book); never overload beyond available capacity; put deep work in high-energy windows; explicitly cut what does not fit; be direct, no fluff.
Return STRICT JSON: {"headline": string, "capacity_read": string, "blocks": [{"time": string, "task": string, "minutes": number, "why": string}], "cut_list": [string], "risk": string}.`,
      JSON.stringify(payload),
    );

    if (!parsed) {
      // Offline: place open tasks into real free time, in order, and cut what doesn't fit today.
      const ctx = await loadCoachContext(supabase, userId, tz);
      const open = ctx.todayTasks.filter((t) => t.status === "pending" || t.status === "in_progress");
      const placed = placeBlocks({
        items: open.map((t) => ({ id: t.id, minutes: t.estimated_minutes ?? 30, preferredStart: t.scheduled_start ? Date.parse(t.scheduled_start) : null })),
        busy: ctx.busy.filter((b) => !open.some((t) => t.scheduled_start && Date.parse(t.scheduled_start) === b.start)),
        now: ctx.now,
        tz,
        work: ctx.work,
        days: 1,
      });
      const by = new Map(placed.map((p) => [p.id, p]));
      const blocks: PlanBlock[] = [];
      const cut: string[] = [];
      for (const t of open) {
        const p = by.get(t.id);
        if (p?.start != null && p.end != null) {
          blocks.push({ time: `${localTime(p.start, tz)}–${localTime(p.end, tz)}`, task: t.title, minutes: t.estimated_minutes ?? 30, why: "Next free slot inside your working hours." });
        } else cut.push(t.title);
      }
      blocks.sort((a, b) => a.time.localeCompare(b.time));
      const cap = ctx.checkin?.date === today && ctx.checkin.available_capacity != null ? `Today's check-in: ${ctx.checkin.available_capacity}% capacity, energy ${ctx.checkin.energy ?? "?"}/10.` : "No check-in today, so capacity wasn't factored in.";
      return {
        headline: open.length ? `${blocks.length} of ${open.length} open task(s) fit in today's free time` : "No open tasks for today",
        capacity_read: `${cap} ${ctx.calendar.connected ? (ctx.calendar.ok ? "Google Calendar events were avoided." : "Google Calendar couldn't be read, so events were not avoided.") : "Google Calendar isn't connected."}`,
        blocks,
        cut_list: cut,
        risk: cut.length ? "More work than free time today — move the cut items instead of squeezing them in." : "",
        offline: true,
      };
    }

    return {
      offline: false,
      headline: String(parsed['headline'] ?? "Plan for today"),
      capacity_read: String(parsed['capacity_read'] ?? ""),
      blocks: Array.isArray(parsed['blocks']) ? (parsed['blocks'] as PlanBlock[]) : [],
      cut_list: Array.isArray(parsed['cut_list']) ? (parsed['cut_list'] as string[]) : [],
      risk: String(parsed['risk'] ?? ""),
    };
  });

// ---------------------------------------------------------------------------
// 2. Weekly summary
// ---------------------------------------------------------------------------

export type WeeklySummary = {
  headline: string;
  wins: string[];
  drift: string[];
  patterns: string[];
  next_week_focus: string[];
  offline: boolean;
  stats: { tasks_completed: number; tasks_planned: number; checkins: number; avg_energy: number | null };
};

export const generateWeeklySummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<WeeklySummary> => {
    const { supabase, userId } = context;
    const since = isoDaysAgo(7);

    const [tasksRes, checkinsRes, outcomesRes] = await Promise.all([
      supabase.from("tasks").select("title,status,task_date,estimated_minutes,actual_minutes,task_type,energy_required")
        .eq("user_id", userId).is("deleted_at", null).gte("task_date", since),
      supabase.from("checkins").select("*").eq("user_id", userId).gte("date", since).order("date"),
      supabase.from("outcomes").select("title,status,priority,deadline,success_metric")
        .eq("user_id", userId).is("deleted_at", null),
    ]);

    const tasks = tasksRes.data ?? [];
    const checkins = checkinsRes.data ?? [];
    const energies = checkins.map((c) => c.energy).filter((e): e is number => typeof e === "number");
    const stats = {
      tasks_completed: tasks.filter((t) => t.status === "done" || t.status === "completed").length,
      tasks_planned: tasks.length,
      checkins: checkins.length,
      avg_energy: energies.length ? Math.round((energies.reduce((a, b) => a + b, 0) / energies.length) * 10) / 10 : null,
    };

    const parsed = await chatJSON(supabase, 
      `You are an execution analyst writing a weekly review for a high performer. Use only the data given.
Be specific and unsentimental. Name real patterns (energy vs completion, overplanning, neglected outcomes).
Return STRICT JSON: {"headline": string, "wins": [string], "drift": [string], "patterns": [string], "next_week_focus": [string]}. Max 4 items per array.`,
      JSON.stringify({ since, stats, tasks, checkins, outcomes: outcomesRes.data ?? [] }),
    );

    if (!parsed) {
      const rate = stats.tasks_planned ? Math.round((stats.tasks_completed / stats.tasks_planned) * 100) : 0;
      const openOld = tasks.filter((t) => t.status !== "done" && t.status !== "completed").length;
      return {
        headline: stats.tasks_planned ? `${stats.tasks_completed} of ${stats.tasks_planned} planned tasks done (${rate}%)` : "No tasks were planned in the last 7 days",
        wins: stats.tasks_completed ? [`${stats.tasks_completed} task(s) completed.`] : [],
        drift: openOld ? [`${openOld} planned task(s) still open.`] : [],
        patterns: stats.avg_energy != null ? [`Average energy ${stats.avg_energy}/10 across ${stats.checkins} check-in(s).`] : [],
        next_week_focus: rate < 60 && stats.tasks_planned ? ["Plan fewer tasks per day than this week."] : [],
        offline: true,
        stats,
      };
    }
    const arr = (k: string) => (Array.isArray(parsed[k]) ? (parsed[k] as string[]) : []);
    return {
      offline: false,
      headline: String(parsed['headline'] ?? "Your week"),
      wins: arr("wins"),
      drift: arr("drift"),
      patterns: arr("patterns"),
      next_week_focus: arr("next_week_focus"),
      stats,
    };
  });

// ---------------------------------------------------------------------------
// 3. Adaptive check-in — AI picks the follow-up questions that matter today
// ---------------------------------------------------------------------------

export type AdaptiveQuestion = { key: string; label: string; placeholder: string };
export type AdaptiveCheckin = {
  greeting: string;
  questions: AdaptiveQuestion[];
  suggested: { energy: number; stress: number; available_capacity: number } | null;
};

export const getAdaptiveCheckin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdaptiveCheckin> => {
    const { supabase, userId } = context;
    const [recentRes, tasksRes] = await Promise.all([
      supabase.from("checkins").select("*").eq("user_id", userId).gte("date", isoDaysAgo(10)).order("date", { ascending: false }),
      supabase.from("tasks").select("title,status,task_date").eq("user_id", userId).is("deleted_at", null).gte("task_date", isoDaysAgo(3)),
    ]);

    const recent = recentRes.data ?? [];
    const parsed = await chatJSON(supabase, 
      `You adapt a daily performance check-in. Based on the user's recent check-ins and recent task follow-through, choose 1-3 short follow-up questions that are actually informative TODAY (skip anything already stable/answered repeatedly).
Also predict plausible starting slider values so the user only adjusts.
Return STRICT JSON: {"greeting": string (one short sentence), "questions": [{"key": string snake_case, "label": string, "placeholder": string}], "suggested": {"energy": 1-10 number, "stress": 1-10 number, "available_capacity": 0-100 number}}.`,
      JSON.stringify({ recent_checkins: recent.slice(0, 7), recent_tasks: tasksRes.data ?? [] }),
    );

    if (!parsed) {
      const last = recent[0];
      return {
        greeting: "Quick calibration.",
        questions: [{ key: "main_risk", label: "What is most likely to derail today?", placeholder: "e.g., back-to-back calls until 2pm" }],
        suggested: last ? { energy: Number(last.energy ?? 7), stress: Number(last.stress ?? 4), available_capacity: Number(last.available_capacity ?? 70) } : null,
      };
    }
    const s = parsed['suggested'] as { energy?: number; stress?: number; available_capacity?: number } | undefined;
    return {
      greeting: String(parsed['greeting'] ?? "Quick calibration."),
      questions: (Array.isArray(parsed['questions']) ? (parsed['questions'] as AdaptiveQuestion[]) : []).slice(0, 3),
      suggested: s
        ? {
            energy: Number(s.energy ?? 7),
            stress: Number(s.stress ?? 4),
            available_capacity: Number(s.available_capacity ?? 70),
          }
        : null,
    };
  });

// Post-save coaching read on the check-in the user just logged.
export const getCheckinInsight = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      energy: z.number(),
      stress: z.number(),
      available_capacity: z.number(),
      main_commitment: z.string().optional().default(""),
      extra: z.record(z.string(), z.string()).optional().default({}),
    }).parse(input),
  )
  .handler(async ({ data, context }): Promise<{ insight: string; adjustment: string }> => {
    const { supabase, userId } = context;
    const { data: recent } = await supabase
      .from("checkins").select("date,energy,stress,available_capacity,sleep_hours")
      .eq("user_id", userId).gte("date", isoDaysAgo(10)).order("date", { ascending: false });

    const parsed = await chatJSON(supabase, 
      `You are a direct performance coach. Given today's check-in and the last days of check-ins, return STRICT JSON:
{"insight": string (1-2 sentences naming the real pattern), "adjustment": string (one concrete change to today's plan)}. No fluff, no medical advice.`,
      JSON.stringify({ today: data, recent: recent ?? [] }),
    );

    if (!parsed) {
      const low = data.energy <= 4 || data.available_capacity <= 40 || data.stress >= 8;
      return {
        insight: low ? "Low capacity today based on what you logged." : "Capacity looks workable today based on what you logged.",
        adjustment: low ? "Keep one must-do task and move the rest." : "Put your hardest task in your first free block.",
      };
    }
    return {
      insight: String(parsed['insight'] ?? ""),
      adjustment: String(parsed['adjustment'] ?? ""),
    };
  });
