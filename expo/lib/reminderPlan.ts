// Pure: no phone APIs here, so the rules can be tested on their own.
import type { GetRemindersOutput } from "./api.gen";
import type { Planned } from "./os/notifications";
import { clock, inQuiet } from "./time";

export const LEAD_MINUTES = 5;

/** Pure: which notifications should exist for these blocks under these preferences. */
export function planReminders(data: GetRemindersOutput, opts: { privatePreviews: boolean; now: number }): Planned<"block">[] {
  const s = data.settings;
  if (!s.enabled) return [];
  const snoozed = s.snoozedUntil ? Date.parse(s.snoozedUntil) : 0;
  const out: Planned<"block">[] = [];
  for (const item of data.items) {
    const start = Date.parse(item.start);
    if (!Number.isFinite(start)) continue;
    const at = new Date(start - LEAD_MINUTES * 60_000);
    if (at.getTime() <= opts.now || at.getTime() < snoozed) continue;
    if (inQuiet(clock(at), s.quietStart, s.quietEnd)) continue;
    const technique = item.technique ? `${item.technique.title}: ${item.technique.line}` : undefined;
    out.push({
      id: item.taskId,
      kind: "block",
      title: opts.privatePreviews ? `Next block at ${clock(new Date(start))}` : `${item.title} at ${clock(new Date(start))}`,
      body: technique,
      at,
      data: { taskId: item.taskId },
    });
  }
  return out;
}
