import { expect, test } from "bun:test";

import { LEAD_MINUTES, planReminders } from "./reminderPlan";

const at = (h: number, m = 0) => new Date(2027, 0, 12, h, m, 0, 0);
const item = (id: string, start: Date, technique: { title: string; line: string; source: string } | null = null) => ({ taskId: id, title: `Task ${id}`, start: start.toISOString(), technique });
const settings = { enabled: true, quietStart: "21:00", quietEnd: "07:00", snoozedUntil: null as string | null };
const now = at(8).getTime();

test("reminders are opt-in: nothing is planned while they are off", () => {
  expect(planReminders({ settings: { ...settings, enabled: false }, items: [item("a", at(10))] }, { privatePreviews: true, now })).toEqual([]);
});

test("a block is announced a few minutes before it starts, with its technique", () => {
  const [r] = planReminders({ settings, items: [item("a", at(10), { title: "Timeboxing", line: "Set the end before you start.", source: "starter" })] }, { privatePreviews: false, now });
  expect(r?.id).toBe("a");
  expect((r?.at as Date).getTime()).toBe(at(10).getTime() - LEAD_MINUTES * 60_000);
  expect(r?.title).toBe("Task a at 10:00");
  expect(r?.body).toBe("Timeboxing: Set the end before you start.");
});

test("private previews keep the task name out of the notification", () => {
  const [r] = planReminders({ settings, items: [item("a", at(10))] }, { privatePreviews: true, now });
  expect(r?.title).toBe("Next block at 10:00");
  expect(JSON.stringify(r)).not.toContain("Task a");
});

test("quiet hours, a snooze and blocks already under way produce no reminder", () => {
  const out = planReminders(
    { settings: { ...settings, snoozedUntil: at(11).toISOString() }, items: [item("quiet", at(22)), item("snoozed", at(10, 30)), item("late", at(8, 2)), item("ok", at(14))] },
    { privatePreviews: true, now },
  );
  expect(out.map((r) => r.id)).toEqual(["ok"]);
});
