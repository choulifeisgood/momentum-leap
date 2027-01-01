import { ToolError, defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { READ_ONLY, caller, reply } from "../access";

export default defineTool({
  name: "find_focus_slots",
  title: "Find focus slots",
  description:
    "Find free stretches inside the signed-in person's working hours over the next days, worked out from their Silicon AI scheduled blocks only. Google Calendar events are not read, so a slot may still clash with an outside meeting. Read-only.",
  inputSchema: {
    days: z.number().int().min(1).max(7).optional().describe("How many days to look at, starting today. Defaults to 2."),
    minMinutes: z.number().int().min(15).max(240).optional().describe("Shortest slot worth returning, in minutes. Defaults to 60."),
    timeZone: z.string().max(64).optional().describe("IANA time zone such as Europe/London. Defaults to the person's saved time zone."),
  },
  annotations: READ_ONLY,
  handler: async ({ days, minMinutes, timeZone }, ctx) => {
    const { sb, userId, tz } = await caller(ctx, timeZone);
    const { loadCoachContext } = await import("@/lib/coachContext.server");
    const { focusSlots, localDateTime } = await import("@/lib/schedule");
    let c;
    try {
      c = await loadCoachContext(sb, userId, tz, { calendar: false });
    } catch {
      throw new ToolError("Scheduled work could not be read.");
    }
    const slots = focusSlots({ now: c.now, tz, work: c.work, busy: c.busy, days: days ?? 2, minMinutes: minMinutes ?? 60 }).map((s) => ({
      start: new Date(s.start).toISOString(),
      end: new Date(s.end).toISOString(),
      minutes: Math.round((s.end - s.start) / 60_000),
      local: `${localDateTime(s.start, tz).replace("T", " ")} to ${localDateTime(s.end, tz).slice(11)}`,
    }));
    return reply({ timeZone: tz, workingHours: c.work, slots, basedOn: "Silicon AI scheduled blocks and working hours only. Google Calendar was not read." });
  },
});
