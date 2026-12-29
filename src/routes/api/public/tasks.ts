import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { Day, Task } from "@/lib/api-schemas/silicon";
import { TASK_COLS, toTask } from "@/lib/phoneTasks.server";

export const Route = createFileRoute("/api/public/tasks")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listTasks",
        summary: "The caller's work for one local day, timed blocks first.",
        input: z.object({ day: Day }),
        output: z.object({ tasks: z.array(Task) }),
        handler: async ({ input, supabase }) => {
          const { data, error } = await supabase
            .from("tasks")
            .select(TASK_COLS)
            .eq("task_date", input.day)
            .is("deleted_at", null)
            .order("scheduled_start", { ascending: true, nullsFirst: false })
            .order("created_at")
            .order("id")
            .limit(200);
          if (error) throw error;
          return { tasks: data.map(toTask) };
        },
      }),
    ),
  },
});
