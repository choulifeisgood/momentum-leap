// Pure Google Calendar rules shared by the website, the phone API and tests.
// Every change is built from what the signed-in person typed and confirmed; event text is data, never instructions.
import { localDateTime, parseLocalDateTime, safeTz } from "@/lib/schedule";

export const GCAL_CONNECTOR = "google_calendar";
export const MAX_CALENDARS = 12;
export const MAX_EVENTS = 60;
export const MAX_GUESTS = 30;

export type CalendarInfo = { id: string; name: string; primary: boolean; canWrite: boolean };
export type Guest = { email: string; status: string; self: boolean };
export type GEvent = {
  id: string;
  calendarId: string;
  title: string;
  start: number;
  end: number;
  allDay: boolean;
  location: string;
  notes: string;
  guests: Guest[];
  recurring: boolean;
  seriesId: string | null;
  etag: string;
  link: string;
  canEdit: boolean;
};

export const validCalendarId = (id: string) => /^[^\s/?#%]{1,200}$/.test(id);
export const validEventId = (id: string) => /^[A-Za-z0-9_-]{1,300}$/.test(id);
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
const clean = (s: unknown, max: number) => String(s ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, max);

type RawCalendar = { id?: string; summary?: string; summaryOverride?: string; primary?: boolean; accessRole?: string; deleted?: boolean; hidden?: boolean };
export function toCalendars(json: unknown): CalendarInfo[] {
  const items = ((json as { items?: RawCalendar[] } | null)?.items ?? []).filter((c) => c && !c.deleted && !c.hidden && typeof c.id === "string" && validCalendarId(c.id));
  return items
    .map((c) => ({ id: String(c.id), name: clean(c.summaryOverride || c.summary, 80) || "Calendar", primary: c.primary === true, canWrite: c.accessRole === "owner" || c.accessRole === "writer" }))
    .sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name))
    .slice(0, MAX_CALENDARS);
}

export type RawGuest = { email?: string; responseStatus?: string; self?: boolean; [k: string]: unknown };
export type RawEvent = {
  id?: string;
  etag?: string;
  status?: string;
  summary?: string;
  location?: string;
  description?: string;
  htmlLink?: string;
  recurringEventId?: string;
  recurrence?: string[];
  attendees?: RawGuest[];
  organizer?: { self?: boolean };
  guestsCanModify?: boolean;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
};

export function toEvent(e: RawEvent, calendarId: string, canWrite: boolean): GEvent | null {
  if (!e || e.status === "cancelled" || typeof e.id !== "string" || !validEventId(e.id)) return null;
  const allDay = !e.start?.dateTime;
  const start = Date.parse(e.start?.dateTime ?? e.start?.date ?? "");
  const end = Date.parse(e.end?.dateTime ?? e.end?.date ?? "");
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  const guests = (e.attendees ?? []).filter((g) => typeof g.email === "string").slice(0, 100).map((g) => ({ email: clean(g.email, 120), status: clean(g.responseStatus, 20) || "needsAction", self: g.self === true }));
  return {
    id: e.id,
    calendarId,
    title: clean(e.summary, 200) || "(no title)",
    start,
    end,
    allDay,
    location: clean(e.location, 300),
    notes: clean(e.description, 2000),
    guests,
    recurring: !!e.recurringEventId || !!e.recurrence?.length,
    seriesId: typeof e.recurringEventId === "string" && validEventId(e.recurringEventId) ? e.recurringEventId : null,
    etag: typeof e.etag === "string" ? e.etag : "",
    link: typeof e.htmlLink === "string" && e.htmlLink.startsWith("https://") ? e.htmlLink : "",
    // Google lets guests edit only when the organiser allowed it.
    canEdit: canWrite && (e.organizer?.self !== false || e.guestsCanModify === true || !e.attendees?.length),
  };
}

export function toEvents(json: unknown, calendarId: string, canWrite: boolean): GEvent[] {
  return ((json as { items?: RawEvent[] } | null)?.items ?? []).flatMap((e) => {
    const ev = toEvent(e, calendarId, canWrite);
    return ev ? [ev] : [];
  });
}

/** Time then id, with the same event seen through two calendars shown once. */
export function mergeEvents(lists: GEvent[][]): GEvent[] {
  const seen = new Set<string>();
  return lists
    .flat()
    .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))
    .filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)))
    .slice(0, MAX_EVENTS);
}

export type Repeat = "none" | "daily" | "weekly" | "monthly";
export type EventInput = {
  title: string;
  /** Wall-clock time in tz: "YYYY-MM-DDTHH:mm". */
  startLocal: string;
  endLocal: string;
  tz: string;
  location: string;
  notes: string;
  /** Comma or line separated addresses. */
  guests: string;
  repeat: Repeat;
  repeatCount: number;
};
export type CleanEvent = { title: string; startLocal: string; endLocal: string; tz: string; start: number; end: number; location: string; notes: string; guests: string[]; repeat: Repeat; repeatCount: number };

const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export function parseGuests(text: string): { ok: string[]; bad: string[] } {
  const ok: string[] = [];
  const bad: string[] = [];
  const seen = new Set<string>();
  for (const piece of text.split(/[,;\n]/)) {
    const raw = piece.trim();
    if (!raw) continue;
    if (!EMAIL.test(raw)) bad.push(raw.slice(0, 80));
    else if (!seen.has(raw.toLowerCase())) {
      seen.add(raw.toLowerCase());
      ok.push(raw);
    }
  }
  return { ok, bad };
}

export function checkEvent(input: EventInput): { ok: true; event: CleanEvent } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const title = clean(input.title, 200);
  if (!title) problems.push("Give the event a title.");
  const tz = safeTz(input.tz);
  if (tz !== input.tz) problems.push("The time zone was not recognised.");
  const start = LOCAL.test(input.startLocal) ? parseLocalDateTime(input.startLocal, tz) : null;
  const end = LOCAL.test(input.endLocal) ? parseLocalDateTime(input.endLocal, tz) : null;
  if (start == null || end == null) problems.push("Choose a start and an end time.");
  else if (end <= start) problems.push("The end must be after the start.");
  else if (end - start > 7 * 86_400_000) problems.push("Keep one event under seven days.");
  const guests = parseGuests(input.guests);
  if (guests.bad.length) problems.push(`A guest address is not valid: ${guests.bad.join(", ")}`);
  if (guests.ok.length > MAX_GUESTS) problems.push(`Use ${MAX_GUESTS} guests or fewer.`);
  const repeat: Repeat = (["none", "daily", "weekly", "monthly"] as const).includes(input.repeat) ? input.repeat : "none";
  const repeatCount = Math.round(input.repeatCount);
  if (repeat !== "none" && !(repeatCount >= 2 && repeatCount <= 100)) problems.push("Choose between 2 and 100 repeats.");
  if (problems.length || start == null || end == null) return { ok: false, problems };
  return { ok: true, event: { title, startLocal: input.startLocal, endLocal: input.endLocal, tz, start, end, location: clean(input.location, 300), notes: clean(input.notes, 2000), guests: guests.ok, repeat, repeatCount: repeat === "none" ? 0 : repeatCount } };
}

export function recurrenceRule(repeat: Repeat, count: number): string[] | null {
  return repeat === "none" ? null : [`RRULE:FREQ=${repeat.toUpperCase()};COUNT=${count}`];
}

/** Google event ids allow 0-9 and a-v, so a request's UUID without dashes is a valid, repeatable id. */
export function eventIdFor(requestId: string): string | null {
  const hex = requestId.toLowerCase().replace(/-/g, "");
  return /^[0-9a-f]{32}$/.test(hex) ? hex : null;
}

// Wall-clock time plus the zone name: Google applies the zone's own daylight-saving rules, also for each repeat.
const when = (local: string, tz: string) => ({ dateTime: `${local}:00`, timeZone: tz });

/** The body for a new event. */
export function createBody(e: CleanEvent, id: string | null): Record<string, unknown> {
  const rule = recurrenceRule(e.repeat, e.repeatCount);
  return {
    ...(id ? { id } : {}),
    summary: e.title,
    start: when(e.startLocal, e.tz),
    end: when(e.endLocal, e.tz),
    ...(e.location ? { location: e.location } : {}),
    ...(e.notes ? { description: e.notes } : {}),
    ...(e.guests.length ? { attendees: e.guests.map((email) => ({ email })) } : {}),
    ...(rule ? { recurrence: rule } : {}),
  };
}

/** Existing guests keep every field Google holds for them (replies, optional, comments); only added or removed people change. */
export function mergeGuests(existing: RawGuest[] | undefined, wanted: string[]): RawGuest[] {
  const want = new Set(wanted.map((w) => w.toLowerCase()));
  const kept = (existing ?? []).filter((g) => typeof g.email === "string" && want.has(g.email.toLowerCase()));
  const have = new Set(kept.map((g) => String(g.email).toLowerCase()));
  return [...kept, ...wanted.filter((w) => !have.has(w.toLowerCase())).map((email) => ({ email }))];
}

/** Only the fields the person changed, so everything else on the event is left exactly as it was. */
export function patchBody(before: RawEvent, beforeView: GEvent, e: CleanEvent): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (e.title !== beforeView.title) out["summary"] = e.title;
  if (e.start !== beforeView.start || e.end !== beforeView.end || beforeView.allDay) {
    out["start"] = when(e.startLocal, e.tz);
    out["end"] = when(e.endLocal, e.tz);
  }
  if (e.location !== beforeView.location) out["location"] = e.location;
  if (e.notes !== beforeView.notes) out["description"] = e.notes;
  const had = beforeView.guests.map((g) => g.email.toLowerCase()).sort().join(",");
  const want = e.guests.map((g) => g.toLowerCase()).sort().join(",");
  if (had !== want) out["attendees"] = mergeGuests(before.attendees, e.guests);
  return out;
}

export function findClashes(events: readonly GEvent[], start: number, end: number, ignoreId?: string | null): GEvent[] {
  return events.filter((e) => !e.allDay && e.id !== ignoreId && (!ignoreId || e.seriesId !== ignoreId) && e.start < end && start < e.end);
}

export function whenText(start: number, end: number, tz: string, allDay = false): string {
  const day = (ms: number) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(ms);
  if (allDay) return `${day(start)}, all day`;
  const s = localDateTime(start, tz).slice(11);
  const e = localDateTime(end, tz).slice(11);
  return day(start) === day(end) ? `${day(start)}, ${s}–${e}` : `${day(start)} ${s} – ${day(end)} ${e}`;
}

/** The exact change, in words, for the confirmation step. */
export function changeLines(before: GEvent | null, e: CleanEvent, notify: boolean): string[] {
  const lines: string[] = [];
  const time = `${whenText(e.start, e.end, e.tz)} (${e.tz})`;
  if (!before) {
    lines.push(`Create "${e.title}"`, `When: ${time}`);
    if (e.repeat !== "none") lines.push(`Repeats ${e.repeat}, ${e.repeatCount} times`);
    if (e.location) lines.push(`Where: ${e.location}`);
    if (e.guests.length) lines.push(`Guests: ${e.guests.join(", ")}`);
  } else {
    if (e.title !== before.title) lines.push(`Title: "${before.title}" → "${e.title}"`);
    if (e.start !== before.start || e.end !== before.end) lines.push(`When: ${whenText(before.start, before.end, e.tz, before.allDay)} → ${time}`);
    if (e.location !== before.location) lines.push(`Where: ${before.location || "none"} → ${e.location || "none"}`);
    if (e.notes !== before.notes) lines.push("Notes changed");
    const had = new Set(before.guests.map((g) => g.email.toLowerCase()));
    const want = new Set(e.guests.map((g) => g.toLowerCase()));
    const added = e.guests.filter((g) => !had.has(g.toLowerCase()));
    const removed = before.guests.filter((g) => !want.has(g.email.toLowerCase())).map((g) => g.email);
    if (added.length) lines.push(`Add guests: ${added.join(", ")}`);
    if (removed.length) lines.push(`Remove guests: ${removed.join(", ")}`);
  }
  const guests = before ? new Set([...before.guests.filter((g) => !g.self).map((g) => g.email), ...e.guests]).size : e.guests.length;
  if (guests) lines.push(notify ? "Google will email the guests about this." : "Guests will not be emailed. The event still appears on their calendars.");
  return lines;
}

/** Fields for editing an event, in the viewer's time zone. */
export function inputFromEvent(e: GEvent, tz: string): EventInput {
  return { title: e.title === "(no title)" ? "" : e.title, startLocal: localDateTime(e.start, tz), endLocal: localDateTime(e.allDay ? e.start + 3_600_000 : e.end, tz), tz, location: e.location, notes: e.notes, guests: e.guests.filter((g) => !g.self).map((g) => g.email).join(", "), repeat: "none", repeatCount: 0 };
}
