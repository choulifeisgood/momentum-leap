import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPost } from "@/lib/api-route";
import { Tz } from "@/lib/api-schemas/silicon";
import type { PlanKind } from "@/lib/planDay";
import { confirmDayPlanImpl } from "@/lib/planDay.server";

export const Route = createFileRoute("/api/public/plan/confirm")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "confirmPlan",
        summary: "Saves a reviewed day plan in one batch after checking availability again. The batch id makes a retry safe.",
        input: z.object({
          batchId: z.uuid(),
          tz: Tz,
          goalId: z.uuid().nullable(),
          items: z
            .array(z.object({ key: z.string().regex(/^\d{1,3}$/), title: z.string().trim().min(1).max(200), minutes: z.number().int().min(5).max(480), startIso: z.string().max(40), kind: z.string().max(10) }))
            .min(1)
            .max(30),
        }),
        output: z.object({
          saved: z.array(z.object({ key: z.string(), taskId: z.string(), title: z.string(), startIso: z.string(), endIso: z.string() })),
          rejected: z.array(z.object({ key: z.string(), title: z.string(), reason: z.string() })),
          repeated: z.boolean(),
          calendarUnchecked: z.boolean(),
        }),
        handler: async ({ input, supabase, userId }) => {
          const items = input.items.map((i) => {
            if (i.kind !== "task" && i.kind !== "meeting" && i.kind !== "break") throw apiError(400, "Unknown kind");
            const kind: PlanKind = i.kind;
            return { ...i, kind };
          });
          return confirmDayPlanImpl({ supabase, userId }, { ...input, items });
        },
      }),
    ),
  },
});
