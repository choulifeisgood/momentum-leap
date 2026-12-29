// Plan day: turns several lines of free text into blocks placed against real
// availability. Pure — the server and the tests share it; nothing here saves.
import { checkSlot, localTime, placeBlocks, roundUp, zonedToUtc, type Interval, type WorkHours } from "@/lib/schedule";

export type PlanKind = "task" | "meeting" | "break";
export type ParsedItem = {
  key: string;
  /** the line exactly as written */
  raw: string;
  title: string;
  kind: PlanKind;
  minutes: number;
  /** 1 = must happen, 2 = normal, 3 = if time allows */
  priority: 1 | 2 | 3;
  /** HH:mm — a fixed commitment that is never moved */
  fixedStart?: string;
  /** HH:mm — must be finished by this time */
  deadline?: string;
};

const CLOCK = String.raw`(\d{1,2})(?::(\d{2}))?\s*(am|pm)?`;
const pad = (n: number) => String(n).padStart(2, "0");

function clock(h: string | undefined, m: string | undefined, ap: string | undefined): string | null {
  if (!h) return null;
  let hour = Number(h);
  const min = m ? Number(m) : 0;
  const mer = ap?.toLowerCase();
  if (mer === "pm" && hour < 12) hour += 12;
  if (mer === "am" && hour === 12) hour = 0;
  if (hour > 23 || min > 59) return null;
  return `${pad(hour)}:${pad(min)}`;
}
const mins = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));

export function parsePlanText(text: string, work: WorkHours): ParsedItem[] {
  const lines = text
    .split(/\r?\n|;/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 30);
  const out: ParsedItem[] = [];

  lines.forEach((raw, i) => {
    let t = raw.replace(/^(?:[-*•]|\d+[.)])\s+/, "");
    let fixedStart: string | undefined;
    let deadline: string | undefined;
    let minutes: number | undefined;
    let priority: 1 | 2 | 3 = 2;

    // "14:00-15:00", "2-3pm", "11am to 12:30pm"
    const range = new RegExp(String.raw`\b(?:from\s+)?${CLOCK}\s*(?:-|–|—|to|until)\s*${CLOCK}`, "i").exec(t);
    if (range && (range[2] || range[3] || range[5] || range[6])) {
      const endAp = range[6];
      let startAp = range[3];
      if (!startAp && endAp && !range[2]) {
        // "11-1pm" starts in the morning; "2-3pm" starts in the afternoon
        startAp = Number(range[1]) > Number(range[4]) && endAp.toLowerCase() === "pm" ? "am" : endAp;
      }
      const s = clock(range[1], range[2], startAp);
      const e = clock(range[4], range[5], endAp ?? (range[5] ? undefined : startAp));
      if (s && e && mins(e) > mins(s)) {
        fixedStart = s;
        minutes = mins(e) - mins(s);
        t = t.replace(range[0], " ");
      }
    }

    const by = new RegExp(String.raw`\b(?:by|due(?:\s+by)?|before|no later than)\s+(?:(eod|end of day|cob)|(noon|midday)|${CLOCK})`, "i").exec(t);
    if (by) {
      if (by[1]) deadline = work.end;
      else if (by[2]) deadline = "12:00";
      else if (by[4] || by[5]) deadline = clock(by[3], by[4], by[5]) ?? undefined;
      if (deadline) t = t.replace(by[0], " ");
    }

    if (!fixedStart) {
      const at = new RegExp(String.raw`(?:\bat\s+|@\s*)(?:(noon|midday)|${CLOCK})`, "i").exec(t);
      if (at) {
        const s = at[1] ? "12:00" : at[3] || at[4] ? clock(at[2], at[3], at[4]) : null;
        if (s) {
          fixedStart = s;
          t = t.replace(at[0], " ");
        }
      }
    }

    if (minutes == null) {
      const hm = /\b(\d{1,2})\s*h(?:r|rs|ours?)?\s*(\d{1,2})\s*m(?:in|ins|inutes)?\b/i.exec(t);
      const h = /\b(\d{1,2}(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)\b/i.exec(t);
      const m = /\b(\d{1,3})\s*(?:m|min|mins|minutes)\b/i.exec(t);
      if (hm) {
        minutes = Number(hm[1]) * 60 + Number(hm[2]);
        t = t.replace(hm[0], " ");
      } else if (h) {
        minutes = Math.round(Number(h[1]) * 60);
        t = t.replace(h[0], " ");
      } else if (m) {
        minutes = Number(m[1]);
        t = t.replace(m[0], " ");
      }
    }

    const hi = /(?:^|\s)(!{1,3})(?=\s|$)|\bp1\b|\b(?:urgent|critical|must(?:-do)?|top priority|high priority)\b/i.exec(t);
    const lo = /\bp3\b|\b(?:low priority|optional|if time(?: allows)?|nice to have)\b/i.exec(t);
    if (hi) {
      priority = 1;
      t = t.replace(hi[0], " ");
    } else if (lo) {
      priority = 3;
      t = t.replace(lo[0], " ");
    }
    t = t.replace(/\bp2\b/i, " ");

    const isBreak = /\b(break|lunch|walk|rest|gym|workout)\b/i.test(t);
    const isMeeting = /\b(call|meeting|demo|1:1|sync|interview|board|stand-?up|pitch|presentation|negotiation|review with|dinner with)\b/i.test(t);
    const kind: PlanKind = isBreak ? "break" : isMeeting && fixedStart ? "meeting" : "task";

    const title = t
      .replace(/\b(?:for|fixed)\s*(?=[,.\s]*$)/i, "")
      .replace(/[([{]\s*[)\]}]/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^[\s,.:;\-–—]+|[\s,.:;\-–—]+$/g, "")
      .trim();
    if (title.length < 2) return;

    const item: ParsedItem = {
      key: String(i),
      raw,
      title: title.charAt(0).toUpperCase() + title.slice(1),
      kind,
      minutes: Math.min(480, Math.max(5, Math.round(minutes ?? (kind === "break" ? (/lunch/i.test(t) ? 45 : 15) : 30)))),
      priority,
    };
    if (fixedStart) item.fixedStart = fixedStart;
    if (deadline) item.deadline = deadline;
    out.push(item);
  });
  return out;
}

export type PlannedItem = ParsedItem & {
  start: number | null;
  end: number | null;
  status: "placed" | "conflict" | "unfit";
  reason?: string;
};

/**
 * Places a parsed list on one local day. Fixed commitments keep their time and
 * are flagged when they collide; flexible work goes into the remaining free
 * time by deadline, then priority, then the order it was written.
 */
export function planDay(items: ParsedItem[], env: { busy: Interval[]; now: number; tz: string; work: WorkHours; date: string }): PlannedItem[] {
  const { now, tz, work, date } = env;
  const dayStart = zonedToUtc(date, work.start, tz);
  const dayEnd = zonedToUtc(date, work.end, tz);
  const from = Math.max(now, dayStart);
  const taken: Interval[] = env.busy.map((b) => ({ ...b }));
  const result = new Map<string, PlannedItem>();

  for (const it of items.filter((x) => x.fixedStart)) {
    const start = zonedToUtc(date, it.fixedStart ?? "00:00", tz);
    const end = start + it.minutes * 60_000;
    const check = checkSlot(start, end, taken, now);
    if (check.ok) result.set(it.key, { ...it, start, end, status: "placed" });
    else {
      result.set(it.key, {
        ...it,
        start,
        end,
        status: "conflict",
        reason: check.reason === "past" ? "This time has already passed." : `Overlaps ${check.with ? `“${check.with}”` : "another commitment"}.`,
      });
    }
    // A fixed commitment blocks its time either way, so flexible work never lands on it.
    if (check.ok || check.reason === "overlap") taken.push({ start, end, label: it.title });
  }

  const flexible = items.filter((x) => !x.fixedStart);
  const place = (it: ParsedItem, preferredStart: number | null) => {
    const [p] = placeBlocks({ items: [{ id: it.key, minutes: it.minutes, preferredStart }], busy: taken, now: from, tz, work, days: 1 });
    const none = `No free ${it.minutes} min left inside working hours (${work.start}–${work.end}).`;
    if (!p || p.start == null || p.end == null || p.end > dayEnd) {
      result.set(it.key, { ...it, start: null, end: null, status: "unfit", reason: from >= dayEnd ? "Working hours for this day are over." : none });
      return;
    }
    if (it.deadline) {
      const dl = zonedToUtc(date, it.deadline, tz);
      if (p.end > dl) {
        result.set(it.key, {
          ...it,
          start: null,
          end: null,
          status: "unfit",
          reason: `Can't be finished by ${it.deadline}: the first free ${it.minutes} min ends at ${localTime(p.end, tz)}.`,
        });
        return;
      }
    }
    taken.push({ start: p.start, end: p.end, label: it.title });
    result.set(it.key, { ...it, start: p.start, end: p.end, status: "placed" });
  };

  const order = (a: ParsedItem, b: ParsedItem) =>
    (a.deadline ? mins(a.deadline) : 9999) - (b.deadline ? mins(b.deadline) : 9999) || a.priority - b.priority || Number(a.key) - Number(b.key);
  const tasks = flexible.filter((x) => x.kind !== "break").sort(order);
  const breaks = flexible.filter((x) => x.kind === "break");

  // Deadline and must-do work gets first pick; breaks then claim the middle of what is left.
  const first = tasks.filter((x) => x.deadline || x.priority === 1);
  const rest = tasks.filter((x) => !first.includes(x));
  for (const it of first) place(it, null);
  breaks.forEach((it, i) => {
    const span = Math.max(0, dayEnd - from);
    place(it, roundUp(from + (span * (i + 1)) / (breaks.length + 1), 15));
  });
  for (const it of rest) place(it, null);

  return items
    .flatMap((it) => {
      const r = result.get(it.key);
      return r ? [r] : [];
    })
    .sort((a, b) => (a.status === "unfit" ? 1 : 0) - (b.status === "unfit" ? 1 : 0) || (a.start ?? 0) - (b.start ?? 0));
}

/** Flexible work can move; fixed commitments are left for explicit editing. */
export function replanText(items: Array<{ title: string; minutes: number; priority: 1 | 2 | 3; fixed: boolean; deadline: string | null }>): string {
  return items.filter((i) => !i.fixed).map((i) =>
    `${i.title} ${i.minutes} min${i.priority === 1 ? " !!" : i.priority === 3 ? " optional" : ""}${i.deadline ? ` by ${i.deadline}` : ""}`,
  ).join("\n");
}
