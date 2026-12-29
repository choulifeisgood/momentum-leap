import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPatch } from "@/lib/api-route";
import { Task } from "@/lib/api-schemas/silicon";
import { TASK_COLS, toTask } from "@/lib/phoneTasks.server";
import { trackingPatch } from "@/lib/taskTracking";

export const Route = createFileRoute("/api/public/tasks/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getTask",
        input: z.object({ id: z.uuid() }),
        output: Task,
        handler: async ({ input, supabase }) => {
          const { data, error } = await supabase.from("tasks").select(TASK_COLS).eq("id", input.id).is("deleted_at", null).maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(404, "Task not found");
          return toTask(data);
        },
      }),
      apiPatch({
        name: "trackTask",
        summary: "Start, pause, finish or reopen a task. Time is counted only while it runs.",
        input: z.object({ id: z.uuid(), action: z.string().max(12) }),
        output: Task,
        handler: async ({ input, supabase }) => {
          const { data: task, error } = await supabase.from("tasks").select("id,started_at,actual_minutes").eq("id", input.id).is("deleted_at", null).maybeSingle();
          if (error) throw error;
          if (!task) throw apiError(404, "Task not found");
          const a = input.action;
          if (a !== "start" && a !== "pause" && a !== "finish" && a !== "reopen") throw apiError(400, "Unknown action");
          const patch = a === "reopen" ? { status: "pending", completed_at: null, started_at: null } : trackingPatch(task, a, Date.now());
          const upd = await supabase.from("tasks").update(patch).eq("id", input.id).select(TASK_COLS).single();
          if (upd.error) throw upd.error;
          return toTask(upd.data);
        },
      }),
    ),
  },
});
