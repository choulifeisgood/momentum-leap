import { expect, test } from "bun:test";

import { inQuiet } from "./time";

test("quiet hours that cross midnight hold reminders late and early", () => {
  expect(inQuiet("22:30", "21:00", "07:00")).toBe(true);
  expect(inQuiet("06:59", "21:00", "07:00")).toBe(true);
  expect(inQuiet("07:00", "21:00", "07:00")).toBe(false);
  expect(inQuiet("12:00", "21:00", "07:00")).toBe(false);
});

test("a same-day quiet window and an empty window", () => {
  expect(inQuiet("13:10", "13:00", "14:00")).toBe(true);
  expect(inQuiet("14:00", "13:00", "14:00")).toBe(false);
  expect(inQuiet("03:00", "08:00", "08:00")).toBe(false);
});
