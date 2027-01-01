import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost, apiPut } from "@/lib/api-route";
import { CalState, CalendarSchema, EventInputSchema, EventSchema, eventOut } from "@/lib/api-schemas/calendar";
import { changeLines, checkEvent, type GEvent } from "@/lib/gcal";
import { listEvents } from "@/lib/gcal.server";
import { addDays, safeTz, zonedToUtc } from "@/lib/schedule";

export const Route = createFileRoute("/api/public/calendar")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "listCalendarEvents",
        summary: "The caller's own Google calendars, and the events in the calendars and dates they chose (their main calendar when none is named). Read-only; nothing is stored.",
        input: z.object({ calendarIds: z.array(z.string().max(220)).max(12), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), days: z.number().int().min(1).max(31), q: z.string().max(200), tz: z.string().max(80) }),
        output: z.object({ state: CalState, calendars: z.array(CalendarSchema), events: z.array(EventSchema), unavailable: z.array(z.string()) }),
        handler: async ({ userId, input }) => {
          const tz = safeTz(input.tz);
          const r = await listEvents(userId, { calendarIds: input.calendarIds, fromMs: zonedToUtc(input.from, "00:00", tz), toMs: zonedToUtc(addDays(input.from, input.days), "00:00", tz), q: input.q });
          const name = (id: string) => r.calendars.find((c) => c.id === id)?.name ?? "Calendar";
          return { state: r.state, calendars: r.calendars, events: r.events.map((e) => eventOut(e, tz, name(e.calendarId))), unavailable: r.unavailable };
        },
      }),
      apiPut({
        name: "previewCalendarChange",
        summary: "Checks the details the caller typed and words the exact change for them to confirm. Writes nothing and reads nothing from Google.",
        input: z.object({
          input: EventInputSchema,
          notify: z.boolean(),
          before: z.object({ title: z.string(), start: z.number(), end: z.number(), allDay: z.boolean(), location: z.string(), notes: z.string(), guests: z.array(z.string().max(200)).max(100) }).nullable(),
        }),
        output: z.object({ ok: z.boolean(), problems: z.array(z.string()), lines: z.array(z.string()), changed: z.boolean() }),
        handler: async ({ input }) => {
          const checked = checkEvent(input.before ? { ...input.input, repeat: "none", repeatCount: 0 } : input.input);
          if (!checked.ok) return { ok: false, problems: checked.problems, lines: [], changed: false };
          const b = input.before;
          const before: GEvent | null = b
            ? { id: "", calendarId: "", title: b.title, start: b.start, end: b.end, allDay: b.allDay, location: b.location, notes: b.notes, guests: b.guests.map((email) => ({ email, status: "", self: false })), recurring: false, seriesId: null, etag: "", link: "", canEdit: true }
            : null;
          const lines = changeLines(before, checked.event, input.notify);
          return { ok: true, problems: [], lines, changed: lines.some((l) => !/^Guests will|^Google will/.test(l)) };
        },
      }),
    ),
  },
});
