import { ToolError, defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_scheduled_work",
  title: "List scheduled work",
  description: "Read the signed-in person's scheduled Silicon AI work blocks for the coming days: title, status, start and end times. Read-only.",
  inputSchema: { days: z.number().int().min(1).max(14).optional().describe("How many days ahead to include, starting now. Defaults to 7.") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ days }, ctx) => {
    const from = Date.now() - 12 * 3_600_000;
    const to = Date.now() + (days ?? 7) * 86_400_000;
    const { data, error } = await supabaseForUser(ctx)
      .from("tasks")
      .select("id,title,status,task_type,estimated_minutes,scheduled_start,scheduled_end")
      .is("deleted_at", null)
      .gte("scheduled_start", new Date(from).toISOString())
      .lt("scheduled_start", new Date(to).toISOString())
      .order("scheduled_start")
      .order("id")
      .limit(100);
    if (error) throw new ToolError("Scheduled work could not be read.");
    const blocks = data.map((t) => ({ id: t.id, title: t.title, status: t.status, kind: t.task_type, minutes: t.estimated_minutes, start: t.scheduled_start, end: t.scheduled_end }));
    return { content: [{ type: "text", text: JSON.stringify({ blocks }) }], structuredContent: { blocks } };
  },
});
