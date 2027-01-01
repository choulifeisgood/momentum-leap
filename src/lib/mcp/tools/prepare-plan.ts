import { ToolError, defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { READ_ONLY, caller, reply } from "../access";

export default defineTool({
  name: "prepare_plan",
  title: "Prepare a plan for approval",
  description:
    "Lay out tasks as a day plan for the signed-in person and return a preview plus a link that opens Silicon AI with the plan waiting, unsent, for them to edit and approve. This tool saves nothing, schedules nothing and sends nothing: the person must open the link and confirm in Silicon AI. The preview uses their working hours and Silicon AI blocks only; Google Calendar is not read here.",
  inputSchema: {
    tasks: z.string().trim().min(3).max(2000).describe("One task per line or separated by semicolons, each with an optional duration, time or priority. Example: 'Write board update 90m high; Call Dana 14:00 30m; Lunch break 45m'."),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Day to plan, YYYY-MM-DD, today up to 7 days ahead. Defaults to today."),
    timeZone: z.string().max(64).optional().describe("IANA time zone such as Europe/London. Defaults to the person's saved time zone."),
  },
  annotations: READ_ONLY,
  handler: async ({ tasks, date, timeZone }, ctx) => {
    const { sb, userId, tz } = await caller(ctx, timeZone);
    const { loadCoachContext } = await import("@/lib/coachContext.server");
    const { parsePlanText, planDay } = await import("@/lib/planDay");
    const { addDays, localTime } = await import("@/lib/schedule");
    const { planReviewUrl } = await import("@/lib/bridge");
    let c;
    try {
      c = await loadCoachContext(sb, userId, tz, { calendar: false });
    } catch {
      throw new ToolError("Your schedule could not be read, so no plan was prepared.");
    }
    const day = date && date >= c.today && date <= addDays(c.today, 7) ? date : c.today;
    const planned = planDay(parsePlanText(tasks, c.work), { busy: c.busy, now: c.now, tz, work: c.work, date: day });
    if (!planned.length) throw new ToolError("No tasks could be read from that text. Put one task per line.");
    const items = planned.map((p) => ({
      title: p.title,
      kind: p.kind,
      minutes: p.minutes,
      status: p.status,
      time: p.start != null && p.end != null ? `${localTime(p.start, tz)}–${localTime(p.end, tz)}` : null,
      reason: p.reason ?? null,
    }));
    return reply({
      saved: false,
      date: day,
      timeZone: tz,
      items,
      didNotFit: items.filter((i) => i.status !== "placed").map((i) => i.title),
      reviewUrl: planReviewUrl(tasks),
      nextStep: "Nothing has been saved. Ask the person to open reviewUrl while signed in to Silicon AI: the plan text appears in the message box, where they can edit it, check it against their calendar and approve it.",
    });
  },
});
