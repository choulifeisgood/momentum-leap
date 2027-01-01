import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiDelete, apiHandlers, apiPatch, apiPost } from "@/lib/api-route";
import { EventInputSchema, WriteSchema, writeOut } from "@/lib/api-schemas/calendar";
import { cancelEvent, createEvent, updateEvent } from "@/lib/gcal.server";

// Every operation here changes the caller's own Google Calendar and is refused without confirmed: true,
// which the phone sends only from the confirmation step.
export const Route = createFileRoute("/api/public/calendar/events")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "createCalendarEvent",
        summary: "Creates one event the caller confirmed. Checked for clashes first; the same requestId never creates a second event; guests are emailed only when notify is true.",
        input: z.object({ calendarId: z.string().max(220), input: EventInputSchema, requestId: z.uuid(), notify: z.boolean(), allowOverlap: z.boolean(), confirmed: z.literal(true) }),
        output: WriteSchema,
        handler: async ({ userId, input }) => writeOut(await createEvent(userId, input)),
      }),
      apiPatch({
        name: "updateCalendarEvent",
        summary: "Changes only the fields the caller edited on one event they chose. Refused when the event changed since it was loaded.",
        input: z.object({ calendarId: z.string().max(220), eventId: z.string().max(320), etag: z.string().min(1).max(200), input: EventInputSchema, notify: z.boolean(), allowOverlap: z.boolean(), confirmed: z.literal(true) }),
        output: WriteSchema,
        handler: async ({ userId, input }) => writeOut(await updateEvent(userId, input)),
      }),
      apiDelete({
        name: "cancelCalendarEvent",
        summary: "Cancels the one occurrence the caller chose, or the whole series only when series is true. Refused when the event changed since it was loaded.",
        input: z.object({ calendarId: z.string().max(220), eventId: z.string().max(320), etag: z.string().min(1).max(200), series: z.boolean(), notify: z.boolean(), confirmed: z.literal(true) }),
        output: WriteSchema,
        handler: async ({ userId, input }) => writeOut(await cancelEvent(userId, input)),
      }),
    ),
  },
});
