// Shapes the phone app uses for Google Calendar. The phone has no copy of the calendar rules,
// so the server words each event's time and each confirmation for it.
import { z } from "zod/v4";
import { localDateTime } from "@/lib/schedule";
import { whenText, type GEvent } from "@/lib/gcal";
import type { WriteResult } from "@/lib/gcal.server";

export const CalState = z.enum(["ok", "none", "reconnect", "denied", "changed", "gone", "clash", "invalid", "error"]);
export const EventInputSchema = z.object({
  title: z.string().max(400),
  startLocal: z.string().max(20),
  endLocal: z.string().max(20),
  tz: z.string().max(80),
  location: z.string().max(600),
  notes: z.string().max(4000),
  guests: z.string().max(6000),
  repeat: z.enum(["none", "daily", "weekly", "monthly"]),
  repeatCount: z.number().int().min(0).max(100),
});
export const CalendarSchema = z.object({ id: z.string(), name: z.string(), primary: z.boolean(), canWrite: z.boolean() });
export const EventSchema = z.object({
  id: z.string(),
  calendarId: z.string(),
  calendarName: z.string(),
  title: z.string(),
  when: z.string(),
  start: z.number(),
  end: z.number(),
  startLocal: z.string(),
  endLocal: z.string(),
  allDay: z.boolean(),
  location: z.string(),
  notes: z.string(),
  guests: z.array(z.string()),
  recurring: z.boolean(),
  inSeries: z.boolean(),
  etag: z.string(),
  canEdit: z.boolean(),
});
export const WriteSchema = z.object({
  state: CalState,
  problems: z.array(z.string()),
  clashes: z.array(z.object({ title: z.string(), when: z.string() })),
  existed: z.boolean(),
});

export function eventOut(e: GEvent, tz: string, calendarName: string): z.infer<typeof EventSchema> {
  return {
    id: e.id,
    calendarId: e.calendarId,
    calendarName,
    title: e.title,
    when: whenText(e.start, e.end, tz, e.allDay),
    start: e.start,
    end: e.end,
    startLocal: localDateTime(e.start, tz),
    endLocal: localDateTime(e.allDay ? e.start + 3_600_000 : e.end, tz),
    allDay: e.allDay,
    location: e.location,
    notes: e.notes,
    guests: e.guests.filter((g) => !g.self).map((g) => g.email),
    recurring: e.recurring,
    inSeries: e.seriesId != null,
    etag: e.etag,
    canEdit: e.canEdit,
  };
}

export const writeOut = (r: WriteResult): z.infer<typeof WriteSchema> => ({ state: r.state, problems: r.problems, clashes: r.clashes, existed: r.existed });
