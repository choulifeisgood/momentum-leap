// Calendar file (.ics) and mail draft text. Pure: both are built in the
// browser and handed to the user — nothing is sent or booked from here.
import { localTime } from "@/lib/schedule";

export type IcsEvent = { uid: string; title: string; start: number; end: number; description?: string };

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");

function fold(line: string): string {
  const parts: string[] = [];
  let rest = line;
  while (rest.length > 73) {
    parts.push(rest.slice(0, 73));
    rest = ` ${rest.slice(73)}`;
  }
  parts.push(rest);
  return parts.join("\r\n");
}

export function buildIcs(events: IcsEvent[], now: number): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Silicon AI//Plan day//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const e of events) {
    lines.push("BEGIN:VEVENT", `UID:${e.uid}@silicon-ai`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(e.start)}`, `DTEND:${stamp(e.end)}`, `SUMMARY:${esc(e.title)}`);
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

export function buildMailDraft(
  items: Array<{ title: string; start: number; end: number }>,
  unfit: Array<{ title: string; minutes: number }>,
  tz: string,
  dayLabel: string,
): { subject: string; body: string } {
  const rows = [...items].sort((a, b) => a.start - b.start).map((i) => `${localTime(i.start, tz)}–${localTime(i.end, tz)}  ${i.title}`);
  const body = [
    `My plan for ${dayLabel} (${tz}):`,
    "",
    ...rows,
    ...(unfit.length ? ["", "Did not fit today:", ...unfit.map((u) => `- ${u.title} (${u.minutes} min)`)] : []),
  ].join("\n");
  return { subject: `Plan for ${dayLabel}`, body };
}
