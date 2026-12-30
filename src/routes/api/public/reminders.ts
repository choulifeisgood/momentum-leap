import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers, apiPatch } from "@/lib/api-route";
import { Tz } from "@/lib/api-schemas/silicon";
import { rankStarters } from "@/lib/playbook";
import { localDate, safeTz } from "@/lib/schedule";
import { activeMethod } from "@/lib/studio.server";

const HM = z.string().regex(/^\d{2}:\d{2}$/);
const Settings = z.object({ enabled: z.boolean(), quietStart: z.string(), quietEnd: z.string(), snoozedUntil: z.string().nullable() });
const COLS = "nudges_enabled,quiet_hours_start,quiet_hours_end,nudge_snoozed_until";
type Row = { nudges_enabled: boolean; quiet_hours_start: string; quiet_hours_end: string; nudge_snoozed_until: string | null };
const toSettings = (p: Row | null) => ({
  enabled: !!p?.nudges_enabled,
  quietStart: (p?.quiet_hours_start ?? "21:00").slice(0, 5),
  quietEnd: (p?.quiet_hours_end ?? "07:00").slice(0, 5),
  snoozedUntil: p?.nudge_snoozed_until ?? null,
});
const short = (text: string) => {
  const one = text.replace(/\s+/g, " ").trim();
  const first = one.split(/(?<=[.!?])\s/)[0] ?? one;
  return first.length > 140 ? `${first.slice(0, 137)}…` : first;
};

export const Route = createFileRoute("/api/public/reminders")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getReminders",
        summary: "Reminder preferences and the next timed blocks, each with one short technique. The phone schedules them locally.",
        input: z.object({ tz: Tz }),
        output: z.object({
          settings: Settings,
          items: z.array(
            z.object({ taskId: z.string(), title: z.string(), start: z.string(), technique: z.object({ title: z.string(), line: z.string(), source: z.string() }).nullable() }),
          ),
        }),
        handler: async ({ input, supabase }) => {
          const tz = safeTz(input.tz);
          const now = Date.now();
          const [prof, tasks] = await Promise.all([
            supabase.from("profiles").select(COLS).maybeSingle(),
            supabase
              .from("tasks")
              .select("id,title,scheduled_start,task_date")
              .is("deleted_at", null)
              .in("status", ["pending", "in_progress"])
              // Work already running needs no "about to start" reminder; a paused block gets its reminder back.
              .is("started_at", null)
              .gt("scheduled_start", new Date(now).toISOString())
              .lt("scheduled_start", new Date(now + 3 * 86_400_000).toISOString())
              .order("scheduled_start")
              .order("id")
              .limit(20),
          ]);
          if (prof.error) throw prof.error;
          if (tasks.error) throw tasks.error;
          void localDate(now, tz);
          const items = await Promise.all(
            tasks.data.map(async (t) => {
              // Only the approved method's title and action leave the server: never its examples, cases or drafts.
              const method = await activeMethod(t.title);
              const starter = method ? null : rankStarters(t.title, 1)[0];
              const technique = method
                ? { title: method.lesson.title, line: short(method.lesson.action || method.lesson.principle), source: "release" }
                : starter
                  ? { title: starter.title, line: short(starter.content), source: "starter" }
                  : null;
              return { taskId: t.id, title: t.title, start: t.scheduled_start ?? "", technique };
            }),
          );
          return { settings: toSettings(prof.data), items };
        },
      }),
      apiPatch({
        name: "updateReminderSettings",
        input: z.object({ enabled: z.boolean().optional(), quietStart: HM.optional(), quietEnd: HM.optional(), snoozedUntil: z.string().max(40).nullable().optional() }),
        output: Settings,
        handler: async ({ input, supabase, userId }) => {
          const patch: Partial<Row> = {};
          if (input.enabled !== undefined) patch.nudges_enabled = input.enabled;
          if (input.quietStart !== undefined) patch.quiet_hours_start = input.quietStart;
          if (input.quietEnd !== undefined) patch.quiet_hours_end = input.quietEnd;
          if (input.snoozedUntil !== undefined) patch.nudge_snoozed_until = input.snoozedUntil;
          const { data, error } = await supabase.from("profiles").update(patch).eq("user_id", userId).select(COLS).maybeSingle();
          if (error) throw error;
          return toSettings(data);
        },
      }),
    ),
  },
});
