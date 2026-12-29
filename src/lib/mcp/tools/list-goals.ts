import { ToolError, defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_goals",
  title: "List goals",
  description: "Read the signed-in person's Silicon AI goals: title, status, deadline and success measure. Read-only.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    const { data, error } = await supabaseForUser(ctx)
      .from("outcomes")
      .select("id,title,status,deadline,success_metric,created_at")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(50);
    if (error) throw new ToolError("Goals could not be read.");
    const goals = data.map((g) => ({ id: g.id, title: g.title, status: g.status, deadline: g.deadline, successMeasure: g.success_metric }));
    return { content: [{ type: "text", text: JSON.stringify({ goals }) }], structuredContent: { goals } };
  },
});
