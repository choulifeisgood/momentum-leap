import { it, expect } from "vitest";
import { trackingPatch } from "@/lib/taskTracking";
const now = Date.parse("2027-01-01T10:20:00Z");
it("start begins running without clearing time already spent", () => {
  expect(trackingPatch({ started_at: null, actual_minutes: 15 }, "start", now)).toEqual({ status: "in_progress", started_at: "2027-01-01T10:20:00.000Z", completed_at: null });
});
it("pause counts only the running interval and clears its start", () => {
  expect(trackingPatch({ started_at: "2027-01-01T10:00:00Z", actual_minutes: 15 }, "pause", now)).toEqual({ status: "in_progress", started_at: null, actual_minutes: 35 });
});
it("finish while paused adds no paused time", () => {
  expect(trackingPatch({ started_at: null, actual_minutes: 35 }, "finish", now)).toEqual({ status: "done", started_at: null, actual_minutes: 35, completed_at: "2027-01-01T10:20:00.000Z" });
});
