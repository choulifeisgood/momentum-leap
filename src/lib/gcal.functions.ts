import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { cancelEvent, createEvent, listCalendars, listEvents, updateEvent } from "@/lib/gcal.server";

const Input = z.object({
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

export const listGoogleEvents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ calendarIds: z.array(z.string().max(220)).max(12), fromMs: z.number(), toMs: z.number(), q: z.string().max(200) }).parse(d))
  .handler(async ({ data, context }) => listEvents(context.userId, data));

// Each write needs confirmed: true, which only the confirmation button sends.
export const createGoogleEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ calendarId: z.string().max(220), input: Input, requestId: z.string().uuid(), notify: z.boolean(), allowOverlap: z.boolean(), confirmed: z.literal(true) }).parse(d))
  .handler(async ({ data, context }) => createEvent(context.userId, data));

export const updateGoogleEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ calendarId: z.string().max(220), eventId: z.string().max(320), etag: z.string().min(1).max(200), input: Input, notify: z.boolean(), allowOverlap: z.boolean(), confirmed: z.literal(true) }).parse(d))
  .handler(async ({ data, context }) => updateEvent(context.userId, data));

export const cancelGoogleEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ calendarId: z.string().max(220), eventId: z.string().max(320), etag: z.string().min(1).max(200), series: z.boolean(), notify: z.boolean(), confirmed: z.literal(true) }).parse(d))
  .handler(async ({ data, context }) => cancelEvent(context.userId, data));

export const listGoogleCalendars = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => listCalendars(context.userId));
