import { ToolError, defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { READ_ONLY, caller, reply } from "../access";

export default defineTool({
  name: "find_founder_method",
  title: "Find a founder method",
  description:
    "Look up the approved Silicon AI founder method that best fits a described situation, by keyword. Returns only the method's title, when it applies, when not to use it and what to do. Examples, ideal answers, sources and drafts are never returned, and none of the person's data is read. Read-only.",
  inputSchema: { situation: z.string().trim().min(3).max(600).describe("The decision or situation in a sentence or two, for example: investor pushes for a lower valuation two days before close.") },
  annotations: READ_ONLY,
  handler: async ({ situation }, ctx) => {
    const { sb } = await caller(ctx);
    const { matchMethod, parseMethods } = await import("@/lib/bridge");
    let env: "preview" | "published" = "published";
    try {
      env = (await import("@/lib/environment.server")).currentEnvironment();
    } catch {
      /* outside a request: the published release is the safe default */
    }
    const { data, error } = await sb.rpc("approved_methods", { env });
    if (error) throw new ToolError("Founder methods could not be read.");
    const { version, methods } = parseMethods(data);
    if (!methods.length) return reply({ matched: false, reason: "No founder release is live yet.", method: null });
    const hit = matchMethod(methods, situation);
    if (!hit) return reply({ matched: false, reason: "No approved method clearly fits this situation.", method: null });
    const m = hit.method;
    return reply({ matched: true, reason: `Shares these terms with the method: ${hit.shared.slice(0, 8).join(", ")}.`, method: { title: m.title, area: m.domain, appliesWhen: m.applies_when, notWhen: m.abstain_when, whatToDo: m.action, releaseVersion: version } });
  },
});
