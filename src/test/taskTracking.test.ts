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
it("a pause seconds after starting is still stored as paused, not as never started", () => {
  const started = trackingPatch({ started_at: null, actual_minutes: null }, "start", now);
  const paused = trackingPatch({ started_at: started.started_at, actual_minutes: null }, "pause", now + 5_000);
  expect(paused).toEqual({ status: "in_progress", started_at: null, actual_minutes: 0 });
});
it("starting a task that is already running keeps its original start", () => {
  expect(trackingPatch({ started_at: "2027-01-01T10:00:00Z", actual_minutes: 5 }, "start", now)).toEqual({ status: "in_progress", started_at: "2027-01-01T10:00:00Z", completed_at: null });
});
it("resume then finish adds only the two running intervals", () => {
  const resumed = trackingPatch({ started_at: null, actual_minutes: 20 }, "start", now);
  expect(trackingPatch({ started_at: resumed.started_at, actual_minutes: 20 }, "finish", now + 10 * 60_000)).toMatchObject({ status: "done", started_at: null, actual_minutes: 30 });
});
