import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { Tz } from "@/lib/api-schemas/silicon";
import { getCoachHomeImpl } from "@/lib/coach.server";

export const Route = createFileRoute("/api/public/home")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getHome",
        summary: "What the chat needs to know before the first message: the next commitment and whether the model is in use.",
        input: z.object({ tz: Tz }),
        output: z.object({
          name: z.string().nullable(),
          aiAvailable: z.boolean(),
          aiReason: z.string().nullable(),
          aiState: z.string(),
          calendarConnected: z.boolean(),
          missedCount: z.number(),
          next: z.object({ kind: z.string(), title: z.string(), time: z.string().nullable(), minutes: z.number().nullable() }).nullable(),
        }),
        handler: async ({ input, supabase, userId }) => {
          const h = await getCoachHomeImpl({ supabase, userId }, input);
          return {
            name: h.name,
            aiAvailable: h.ai.available,
            aiReason: h.ai.reason,
            aiState: h.ai.state,
            calendarConnected: h.calendarConnected,
            missedCount: h.missedCount,
            next: h.next ? { kind: h.next.kind, title: h.next.title, time: h.next.time, minutes: h.next.kind === "task" ? h.next.minutes : null } : null,
          };
        },
      }),
    ),
  },
});
