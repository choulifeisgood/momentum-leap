import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/goals")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listGoals",
        summary: "The caller's goals with how much of their work is done.",
        output: z.object({
          goals: z.array(
            z.object({ id: z.string(), title: z.string(), status: z.string(), deadline: z.string().nullable(), successMetric: z.string().nullable(), openTasks: z.number(), doneTasks: z.number() }),
          ),
        }),
        handler: async ({ supabase }) => {
          const { data, error } = await supabase
            .from("outcomes")
            .select("id,title,status,deadline,success_metric,created_at")
            .is("deleted_at", null)
            .order("created_at", { ascending: false })
            .order("id")
            .limit(100);
          if (error) throw error;
          const ids = data.map((g) => g.id);
          const counts = new Map<string, { open: number; done: number }>();
          if (ids.length) {
            const t = await supabase.from("tasks").select("outcome_id,status").in("outcome_id", ids).is("deleted_at", null).limit(1000);
            if (t.error) throw t.error;
            for (const row of t.data) {
              const c = counts.get(row.outcome_id ?? "") ?? { open: 0, done: 0 };
              if (row.status === "done") c.done++;
              else c.open++;
              counts.set(row.outcome_id ?? "", c);
            }
          }
          return {
            goals: data.map((g) => ({ id: g.id, title: g.title, status: g.status, deadline: g.deadline, successMetric: g.success_metric, openTasks: counts.get(g.id)?.open ?? 0, doneTasks: counts.get(g.id)?.done ?? 0 })),
          };
        },
      }),
    ),
  },
});
