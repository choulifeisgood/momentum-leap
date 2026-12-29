import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";
import { PlanItem, Tz } from "@/lib/api-schemas/silicon";
import { previewDayPlanImpl } from "@/lib/planDay.server";

export const Route = createFileRoute("/api/public/plan/preview")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "previewPlan",
        summary: "Read-only: places several tasks against real busy time. Saves nothing.",
        input: z.object({ text: z.string().min(1).max(6000), date: z.string().max(10), tz: Tz }),
        output: z.object({
          date: z.string(),
          tz: z.string(),
          workStart: z.string(),
          workEnd: z.string(),
          items: z.array(PlanItem),
          calendarConnected: z.boolean(),
          calendarUnchecked: z.boolean(),
          calendarEvents: z.number(),
          goals: z.array(z.object({ id: z.string(), title: z.string() })),
        }),
        handler: async ({ input, supabase, userId }) => {
          const p = await previewDayPlanImpl({ supabase, userId }, input);
          return { date: p.date, tz: p.tz, workStart: p.work.start, workEnd: p.work.end, items: p.items, calendarConnected: p.calendarConnected, calendarUnchecked: p.calendarUnchecked, calendarEvents: p.calendarEvents, goals: p.goals };
        },
      }),
    ),
  },
});
