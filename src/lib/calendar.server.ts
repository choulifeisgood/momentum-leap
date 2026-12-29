// Server-only: reads the signed-in user's Google Calendar through the connector.
import type { Interval } from "@/lib/schedule";

const GATEWAY_BASE_URL = "https://connector-gateway.lovable.dev";
const CONNECTOR_ID = "google_calendar";

export type CalEvent = { summary: string; start: number; end: number; allDay: boolean };
export type CalendarRead = {
  connected: boolean;
  /** false when connected but the calendar could not be read */
  ok: boolean;
  events: CalEvent[];
};

export async function readCalendar(userId: string, fromMs: number, toMs: number): Promise<CalendarRead> {
  try {
    const { getConnectionKeyForUser } = await import("@/lib/appUserConnections.server");
    const key = await getConnectionKeyForUser(userId, CONNECTOR_ID);
    if (!key) return { connected: false, ok: true, events: [] };
    const { callAsAppUser } = await import("@/integrations/lovable/appUserConnector");
    const params = new URLSearchParams({
      timeMin: new Date(fromMs).toISOString(),
      timeMax: new Date(toMs).toISOString(),
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "100",
    });
    const res = await callAsAppUser({
      gatewayBaseUrl: GATEWAY_BASE_URL,
      connectionAPIKey: key,
      connectorId: CONNECTOR_ID,
      path: `/calendar/v3/calendars/primary/events?${params.toString()}`,
    });
    if (!res.ok) {
      console.error(`[calendar] read failed [${res.status}]: ${(await res.text()).slice(0, 300)}`);
      return { connected: true, ok: false, events: [] };
    }
    const json = (await res.json()) as {
      items?: Array<{
        summary?: string;
        status?: string;
        transparency?: string;
        start?: { dateTime?: string; date?: string };
        end?: { dateTime?: string; date?: string };
      }>;
    };
    const events: CalEvent[] = [];
    for (const e of json.items ?? []) {
      if (e.status === "cancelled") continue;
      const allDay = !e.start?.dateTime;
      const start = Date.parse(e.start?.dateTime ?? e.start?.date ?? "");
      const end = Date.parse(e.end?.dateTime ?? e.end?.date ?? "");
      if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
      events.push({ summary: e.summary ?? "Busy", start, end, allDay });
    }
    return { connected: true, ok: true, events };
  } catch (e) {
    console.error("[calendar] read error", e);
    return { connected: false, ok: false, events: [] };
  }
}

/** Timed events block time; all-day events are context only. */
export function calendarBusy(read: CalendarRead): Interval[] {
  return read.events.filter((e) => !e.allDay).map((e) => ({ start: e.start, end: e.end, label: e.summary }));
}

export async function createCalendarEvent(
  userId: string,
  event: { title: string; start: number; end: number },
): Promise<{ ok: true; id: string } | { ok: false; reason: "not_connected" | "failed" }> {
  const { getConnectionKeyForUser } = await import("@/lib/appUserConnections.server");
  const key = await getConnectionKeyForUser(userId, CONNECTOR_ID);
  if (!key) return { ok: false, reason: "not_connected" };
  const { callAsAppUser } = await import("@/integrations/lovable/appUserConnector");
  const res = await callAsAppUser({
    gatewayBaseUrl: GATEWAY_BASE_URL,
    connectionAPIKey: key,
    connectorId: CONNECTOR_ID,
    path: "/calendar/v3/calendars/primary/events",
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        summary: event.title,
        description: "Planned in Alpha Momentum",
        start: { dateTime: new Date(event.start).toISOString() },
        end: { dateTime: new Date(event.end).toISOString() },
      }),
    },
  });
  if (!res.ok) {
    console.error(`[calendar] create failed [${res.status}]: ${(await res.text()).slice(0, 300)}`);
    return { ok: false, reason: "failed" };
  }
  const json = (await res.json()) as { id?: string };
  return json.id ? { ok: true, id: json.id } : { ok: false, reason: "failed" };
}
