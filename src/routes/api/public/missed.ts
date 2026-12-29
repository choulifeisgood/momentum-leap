import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { Tz } from "@/lib/api-schemas/silicon";
import { applyRescheduleImpl, previewRescheduleImpl } from "@/lib/coach.server";

export const Route = createFileRoute("/api/public/missed")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "previewMissed",
        summary: "Missed work with the next free slot for each. Moves nothing.",
        input: z.object({ tz: Tz }),
        output: z.object({
          calendarConnected: z.boolean(),
          calendarUnchecked: z.boolean(),
          items: z.array(z.object({ taskId: z.string(), title: z.string(), minutes: z.number(), oldLabel: z.string(), newStartIso: z.string().nullable(), newLabel: z.string().nullable() })),
        }),
        handler: async ({ input, supabase, userId }) => previewRescheduleImpl({ supabase, userId }, input),
      }),
      apiPost({
        name: "rescheduleMissed",
        summary: "Moves the missed tasks the person approved, checking each slot again.",
        input: z.object({ tz: Tz, items: z.array(z.object({ taskId: z.uuid(), startIso: z.string().max(40) })).min(1).max(20) }),
        output: z.object({ moved: z.number(), skipped: z.number() }),
        handler: async ({ input, supabase, userId }) => applyRescheduleImpl({ supabase, userId }, input),
      }),
    ),
  },
});
