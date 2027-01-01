// Server-only: the signed-in person's own Google Calendar through the per-user connector.
// Reads are bounded to the calendars and dates they chose. Every write is one confirmed request:
// it is checked for clashes, sent with a conditional header so a changed event is never overwritten,
// and guests are emailed only when the person ticked that.
import {
  GCAL_CONNECTOR,
  MAX_CALENDARS,
  MAX_EVENTS,
  checkEvent,
  createBody,
  eventIdFor,
  findClashes,
  mergeEvents,
  patchBody,
  toCalendars,
  toEvent,
  toEvents,
  validCalendarId,
  validEventId,
  whenText,
  type CalendarInfo,
  type EventInput,
  type GEvent,
  type RawEvent,
} from "@/lib/gcal";

const GATEWAY = "https://connector-gateway.lovable.dev";
const TIMEOUT_MS = 10_000;

/**
 * ok: done. none: not connected. reconnect: access must be renewed. denied: Google refused (no permission on that calendar or event).
 * changed: the event was edited elsewhere since it was loaded. gone: it no longer exists. clash: it overlaps other events and overlap was not accepted.
 * invalid: the request has a problem. error: Google Calendar could not be reached; nothing changed.
 */
export type CalState = "ok" | "none" | "reconnect" | "denied" | "changed" | "gone" | "clash" | "invalid" | "error";
export type Clash = { title: string; when: string };
export type WriteResult = { state: CalState; event: GEvent | null; problems: string[]; clashes: Clash[]; existed: boolean };
const done = (state: CalState, extra: Partial<WriteResult> = {}): WriteResult => ({ state, event: null, problems: [], clashes: [], existed: false, ...extra });

async function keyFor(userId: string) {
  const { getConnectionKeyForUser } = await import("@/lib/appUserConnections.server");
  return getConnectionKeyForUser(userId, GCAL_CONNECTOR);
}

async function call(key: string, path: string, init?: RequestInit): Promise<Response> {
  const { callAsAppUser } = await import("@/integrations/lovable/appUserConnector");
  return callAsAppUser({ gatewayBaseUrl: GATEWAY, connectionAPIKey: key, connectorId: GCAL_CONNECTOR, path, init: { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) } });
}

async function failure(userId: string, res: Response): Promise<CalState> {
  const text = await res.text().catch(() => "");
  let type = "";
  try {
    type = String((JSON.parse(text) as { type?: unknown }).type ?? "");
  } catch {
    /* not JSON */
  }
  if (res.status === 401 && type === "unknown_connection_api_key") {
    const { deleteConnectionForUser } = await import("@/lib/appUserConnections.server");
    await deleteConnectionForUser(userId, GCAL_CONNECTOR);
    return "none";
  }
  if (res.status === 401) return type.startsWith("credential_") ? "reconnect" : "error";
  // Status only: the reply can echo event details, which never go into logs.
  console.error(`[calendar] request refused [${res.status}]`);
  if (res.status === 403) return "denied";
  if (res.status === 412) return "changed";
  if (res.status === 404 || res.status === 410) return "gone";
  if (res.status === 400) return "invalid";
  return "error";
}

const cal = (id: string) => `/calendar/v3/calendars/${encodeURIComponent(id)}`;

export async function listCalendars(userId: string): Promise<{ state: CalState; calendars: CalendarInfo[] }> {
  try {
    const key = await keyFor(userId);
    if (!key) return { state: "none", calendars: [] };
    const res = await call(key, "/calendar/v3/users/me/calendarList?minAccessRole=reader&maxResults=100&fields=items(id,summary,summaryOverride,primary,accessRole,deleted,hidden)");
    if (!res.ok) return { state: await failure(userId, res), calendars: [] };
    return { state: "ok", calendars: toCalendars(await res.json()) };
  } catch {
    console.error("[calendar] calendars could not be listed");
    return { state: "error", calendars: [] };
  }
}

const EVENT_FIELDS = "items(id,etag,status,summary,location,description,htmlLink,recurringEventId,attendees(email,responseStatus,self),organizer/self,guestsCanModify,start,end)";

async function eventsIn(key: string, c: CalendarInfo, fromMs: number, toMs: number, q: string): Promise<GEvent[] | null> {
  try {
    const params = new URLSearchParams({ timeMin: new Date(fromMs).toISOString(), timeMax: new Date(toMs).toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: String(MAX_EVENTS), fields: EVENT_FIELDS });
    if (q) params.set("q", q);
    const res = await call(key, `${cal(c.id)}/events?${params}`);
    if (!res.ok) {
      console.error(`[calendar] events read refused [${res.status}]`);
      return null;
    }
    return toEvents(await res.json(), c.id, c.canWrite);
  } catch {
    return null;
  }
}

export type EventsQuery = { calendarIds: string[]; fromMs: number; toMs: number; q: string };
export type EventsResult = { state: CalState; calendars: CalendarInfo[]; events: GEvent[]; unavailable: string[] };

/** Events from the calendars the person selected, read in parallel. A calendar that fails is named; the others still show. */
export async function listEvents(userId: string, query: EventsQuery): Promise<EventsResult> {
  const listed = await listCalendars(userId);
  if (listed.state !== "ok") return { state: listed.state, calendars: [], events: [], unavailable: [] };
  const key = await keyFor(userId);
  if (!key) return { state: "none", calendars: [], events: [], unavailable: [] };
  const span = query.toMs - query.fromMs;
  if (!(span > 0 && span <= 93 * 86_400_000)) return { state: "invalid", calendars: listed.calendars, events: [], unavailable: [] };
  const wanted = new Set(query.calendarIds);
  const chosen = (wanted.size ? listed.calendars.filter((c) => wanted.has(c.id)) : listed.calendars.filter((c) => c.primary)).slice(0, MAX_CALENDARS);
  const q = query.q.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 120);
  const lists = await Promise.all(chosen.map((c) => eventsIn(key, c, query.fromMs, query.toMs, q)));
  const unavailable = chosen.filter((_, i) => lists[i] == null).map((c) => c.name);
  if (chosen.length && unavailable.length === chosen.length) return { state: "error", calendars: listed.calendars, events: [], unavailable };
  return { state: "ok", calendars: listed.calendars, events: mergeEvents(lists.filter((l): l is GEvent[] => l != null)), unavailable };
}

/** Timed events that overlap a window on the target calendar and the primary one. Null when the check itself failed. */
async function clashesFor(key: string, calendars: CalendarInfo[], targetId: string, start: number, end: number, ignoreId: string | null, tz: string): Promise<Clash[] | null> {
  const check = calendars.filter((c) => c.id === targetId || c.primary);
  const lists = await Promise.all(check.map((c) => eventsIn(key, c, start, end, "")));
  if (lists.some((l) => l == null)) return null;
  return findClashes(mergeEvents(lists as GEvent[][]), start, end, ignoreId).slice(0, 8).map((e) => ({ title: e.title, when: whenText(e.start, e.end, tz) }));
}

type Target = { key: string; calendars: CalendarInfo[]; calendar: CalendarInfo };
async function target(userId: string, calendarId: string): Promise<Target | WriteResult> {
  if (!validCalendarId(calendarId)) return done("invalid", { problems: ["Choose a calendar."] });
  const key = await keyFor(userId);
  if (!key) return done("none");
  const listed = await listCalendars(userId);
  if (listed.state !== "ok") return done(listed.state);
  // Only a calendar this account actually lists can be written to, and only when Google says it is writable.
  const calendar = listed.calendars.find((c) => c.id === calendarId);
  if (!calendar) return done("gone", { problems: ["That calendar is not in your account."] });
  if (!calendar.canWrite) return done("denied", { problems: [`You can view "${calendar.name}" but not change it.`] });
  return { key, calendars: listed.calendars, calendar };
}

const json = (method: string, body: unknown, etag?: string): RequestInit => ({ method, headers: { "Content-Type": "application/json", ...(etag ? { "If-Match": etag } : {}) }, body: JSON.stringify(body) });
const updates = (notify: boolean) => `sendUpdates=${notify ? "all" : "none"}`;

export type CreateRequest = { calendarId: string; input: EventInput; requestId: string; notify: boolean; allowOverlap: boolean };

export async function createEvent(userId: string, r: CreateRequest): Promise<WriteResult> {
  try {
    const checked = checkEvent(r.input);
    if (!checked.ok) return done("invalid", { problems: checked.problems });
    const id = eventIdFor(r.requestId);
    if (!id) return done("invalid", { problems: ["The request could not be identified. Try again."] });
    const t = await target(userId, r.calendarId);
    if ("state" in t) return t;
    const e = checked.event;
    if (!r.allowOverlap) {
      const clashes = await clashesFor(t.key, t.calendars, t.calendar.id, e.start, e.end, id, e.tz);
      if (clashes == null) return done("error", { problems: ["Your calendar could not be checked for clashes, so nothing was created."] });
      if (clashes.length) return done("clash", { clashes });
    }
    const res = await call(t.key, `${cal(t.calendar.id)}/events?${updates(r.notify)}`, json("POST", createBody(e, id)));
    if (res.status === 409) {
      // The same confirmed request arrived twice: the event already exists, so it is returned instead of created again.
      const again = await call(t.key, `${cal(t.calendar.id)}/events/${id}`);
      if (!again.ok) return done(await failure(userId, again));
      return done("ok", { event: toEvent((await again.json()) as RawEvent, t.calendar.id, true), existed: true });
    }
    if (!res.ok) return done(await failure(userId, res));
    return done("ok", { event: toEvent((await res.json()) as RawEvent, t.calendar.id, true) });
  } catch {
    console.error("[calendar] create failed");
    return done("error");
  }
}

export type UpdateRequest = { calendarId: string; eventId: string; etag: string; input: EventInput; notify: boolean; allowOverlap: boolean };

export async function updateEvent(userId: string, r: UpdateRequest): Promise<WriteResult> {
  try {
    const checked = checkEvent({ ...r.input, repeat: "none", repeatCount: 0 });
    if (!checked.ok) return done("invalid", { problems: checked.problems });
    if (!validEventId(r.eventId) || !r.etag) return done("invalid", { problems: ["That event could not be identified. Reload and try again."] });
    const t = await target(userId, r.calendarId);
    if ("state" in t) return t;
    const current = await call(t.key, `${cal(t.calendar.id)}/events/${r.eventId}`);
    if (!current.ok) return done(await failure(userId, current));
    const raw = (await current.json()) as RawEvent;
    const view = toEvent(raw, t.calendar.id, true);
    if (!view) return done("gone");
    if (raw.etag !== r.etag) return done("changed", { event: view });
    const e = checked.event;
    const body = patchBody(raw, view, e);
    if (!Object.keys(body).length) return done("ok", { event: view, existed: true });
    if (("start" in body) && !r.allowOverlap) {
      const clashes = await clashesFor(t.key, t.calendars, t.calendar.id, e.start, e.end, view.id, e.tz);
      if (clashes == null) return done("error", { problems: ["Your calendar could not be checked for clashes, so nothing was changed."] });
      if (clashes.length) return done("clash", { clashes });
    }
    // PATCH changes only the named fields; If-Match makes Google refuse when the event changed after it was loaded.
    const res = await call(t.key, `${cal(t.calendar.id)}/events/${r.eventId}?${updates(r.notify)}`, json("PATCH", body, r.etag));
    if (!res.ok) return done(await failure(userId, res), { event: view });
    return done("ok", { event: toEvent((await res.json()) as RawEvent, t.calendar.id, true) });
  } catch {
    console.error("[calendar] update failed");
    return done("error");
  }
}

export type CancelRequest = { calendarId: string; eventId: string; etag: string; series: boolean; notify: boolean };

/** Cancels the one occurrence the person chose, or the whole series only when they said so. */
export async function cancelEvent(userId: string, r: CancelRequest): Promise<WriteResult> {
  try {
    if (!validEventId(r.eventId) || !r.etag) return done("invalid", { problems: ["That event could not be identified. Reload and try again."] });
    const t = await target(userId, r.calendarId);
    if ("state" in t) return t;
    const current = await call(t.key, `${cal(t.calendar.id)}/events/${r.eventId}`);
    if (!current.ok) return done(await failure(userId, current));
    const raw = (await current.json()) as RawEvent;
    if (raw.status === "cancelled") return done("gone");
    if (raw.etag !== r.etag) return done("changed", { event: toEvent(raw, t.calendar.id, true) });
    let id = r.eventId;
    let etag = r.etag;
    if (r.series) {
      if (!raw.recurringEventId || !validEventId(raw.recurringEventId)) return done("invalid", { problems: ["This event is not part of a series."] });
      const parent = await call(t.key, `${cal(t.calendar.id)}/events/${raw.recurringEventId}?fields=id,etag,status`);
      if (!parent.ok) return done(await failure(userId, parent));
      const p = (await parent.json()) as RawEvent;
      if (!p.etag) return done("error");
      id = raw.recurringEventId;
      etag = p.etag;
    }
    const res = await call(t.key, `${cal(t.calendar.id)}/events/${id}?${updates(r.notify)}`, { method: "DELETE", headers: { "If-Match": etag } });
    if (!res.ok) return done(await failure(userId, res));
    return done("ok");
  } catch {
    console.error("[calendar] cancel failed");
    return done("error");
  }
}
