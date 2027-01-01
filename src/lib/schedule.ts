// Pure scheduling helpers. Everything is epoch milliseconds; a timezone is only
// used to turn a local wall-clock time into an instant and back.

export type Interval = { start: number; end: number; label?: string };
export type WorkHours = { start: string; end: string };

const MIN = 60_000;
const HM = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export function safeTz(tz: string | null | undefined): string {
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

function zonedParts(ms: number, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), mi: get("minute"), s: get("second") };
}

function offsetMs(ms: number, tz: string) {
  const p = zonedParts(ms, tz);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar date (YYYY-MM-DD) of an instant in a timezone. */
export function localDate(ms: number, tz: string): string {
  const p = zonedParts(ms, tz);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

/** Local wall-clock time (HH:mm) of an instant in a timezone. */
export function localTime(ms: number, tz: string): string {
  const p = zonedParts(ms, tz);
  return `${pad(p.h)}:${pad(p.mi)}`;
}

/** "YYYY-MM-DDTHH:mm" for datetime-local inputs. */
export function localDateTime(ms: number, tz: string): string {
  return `${localDate(ms, tz)}T${localTime(ms, tz)}`;
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Instant for a local date + HH:mm in a timezone. */
export function zonedToUtc(date: string, hm: string, tz: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = hm.split(":").map(Number);
  const guess = Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, h ?? 0, mi ?? 0);
  const off = offsetMs(guess, tz);
  let res = guess - off;
  const off2 = offsetMs(res, tz);
  if (off2 !== off) res = guess - off2;
  return res;
}

/** Parses "YYYY-MM-DDTHH:mm" in a timezone; null when malformed. */
export function parseLocalDateTime(value: string | null | undefined, tz: string): number | null {
  if (!value) return null;
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(value);
  if (!m || !m[1] || !m[2]) return null;
  const ms = zonedToUtc(m[1], m[2], tz);
  return Number.isFinite(ms) ? ms : null;
}

export function normalizeWorkHours(raw: unknown): WorkHours {
  const r = (raw ?? {}) as { start?: unknown; end?: unknown };
  const start = typeof r.start === "string" && HM.test(r.start) ? r.start : "09:00";
  const end = typeof r.end === "string" && HM.test(r.end) ? r.end : "18:00";
  return end > start ? { start: start.padStart(5, "0"), end: end.padStart(5, "0") } : { start: "09:00", end: "18:00" };
}

export function mergeBusy(list: Interval[]): Interval[] {
  const sorted = list.filter((b) => b.end > b.start).sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const b of sorted) {
    const last = out[out.length - 1];
    if (last && b.start <= last.end) last.end = Math.max(last.end, b.end);
    else out.push({ start: b.start, end: b.end });
  }
  return out;
}

export function roundUp(ms: number, stepMin = 15): number {
  const step = stepMin * MIN;
  return Math.ceil(ms / step) * step;
}

export type SlotCheck =
  | { ok: true }
  | { ok: false; reason: "past" | "overlap"; with?: string };

/** A slot is valid when it has not started in the past and touches no busy block. */
export function checkSlot(start: number, end: number, busy: Interval[], now: number): SlotCheck {
  if (start < now - MIN) return { ok: false, reason: "past" };
  const hit = busy.find((b) => start < b.end && end > b.start);
  if (hit) return hit.label ? { ok: false, reason: "overlap", with: hit.label } : { ok: false, reason: "overlap" };
  return { ok: true };
}

export type PlaceItem = { id: string; minutes: number; preferredStart?: number | null };
export type Placed = { id: string; start: number | null; end: number | null; moved: boolean };

/**
 * Places items in order into free time: never in the past, never overlapping a
 * busy block or each other, and (unless the preferred time is free) only inside
 * working hours over the next `days` days.
 */
export function placeBlocks(opts: {
  items: PlaceItem[];
  busy: Interval[];
  now: number;
  tz: string;
  work: WorkHours;
  days?: number;
}): Placed[] {
  const { items, now, tz, work } = opts;
  const days = opts.days ?? 7;
  const taken: Interval[] = opts.busy.map((b) => ({ ...b }));
  const earliest = roundUp(now, 5);
  const today = localDate(now, tz);
  const out: Placed[] = [];

  for (const item of items) {
    const dur = Math.max(5, Math.round(item.minutes || 30)) * MIN;
    let placed: Interval | null = null;

    const pref = item.preferredStart;
    if (pref != null && checkSlot(pref, pref + dur, taken, now).ok) {
      placed = { start: pref, end: pref + dur };
    } else {
      const merged = mergeBusy(taken);
      const from = pref != null && pref > earliest ? pref : earliest;
      for (let i = 0; i < days && !placed; i++) {
        const date = addDays(today, i);
        const winStart = zonedToUtc(date, work.start, tz);
        const winEnd = zonedToUtc(date, work.end, tz);
        let cursor = Math.max(winStart, roundUp(from, 5));
        for (const b of merged) {
          if (b.end <= cursor) continue;
          if (b.start >= winEnd) break;
          if (b.start - cursor >= dur) break;
          cursor = Math.max(cursor, roundUp(b.end, 5));
        }
        if (cursor + dur <= winEnd && checkSlot(cursor, cursor + dur, merged, now).ok) {
          placed = { start: cursor, end: cursor + dur };
        }
      }
    }

    if (placed) {
      taken.push(placed);
      out.push({ id: item.id, start: placed.start, end: placed.end, moved: pref != null && pref !== placed.start });
    } else {
      out.push({ id: item.id, start: null, end: null, moved: false });
    }
  }
  return out;
}

/** True when a local HH:mm falls inside quiet hours; handles ranges that wrap midnight. */
export function inQuietHours(hm: string, start: string, end: string): boolean {
  if (!HM.test(hm) || !HM.test(start) || !HM.test(end) || start === end) return false;
  const t = hm.padStart(5, "0");
  const s = start.padStart(5, "0");
  const e = end.padStart(5, "0");
  return s < e ? t >= s && t < e : t >= s || t < e;
}

export function browserTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** Free stretches inside working hours over the coming days, at least `minMinutes` long, starting on a 15-minute mark. */
export function focusSlots(opts: { now: number; tz: string; work: WorkHours; busy: Interval[]; days: number; minMinutes: number; max?: number }): Interval[] {
  const busy = mergeBusy(opts.busy);
  const need = Math.max(15, opts.minMinutes) * 60_000;
  const out: Interval[] = [];
  const today = localDate(opts.now, opts.tz);
  for (let d = 0; d < Math.max(1, opts.days); d++) {
    const date = addDays(today, d);
    const dayEnd = zonedToUtc(date, opts.work.end, opts.tz);
    let cursor = roundUp(Math.max(zonedToUtc(date, opts.work.start, opts.tz), opts.now));
    for (const b of busy) {
      if (b.end <= cursor) continue;
      if (b.start >= dayEnd) break;
      if (b.start - cursor >= need) out.push({ start: cursor, end: b.start });
      cursor = roundUp(Math.max(cursor, b.end));
    }
    if (dayEnd - cursor >= need) out.push({ start: cursor, end: dayEnd });
  }
  return out.slice(0, opts.max ?? 20);
}
