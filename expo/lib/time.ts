export const deviceTz = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};

const two = (n: number) => String(n).padStart(2, "0");

/** The device's local calendar day, YYYY-MM-DD. */
export const dayKey = (d: Date): string => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

export const addDay = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export const clock = (iso: string | Date): string => {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
};

/** "YYYY-MM-DDTHH:mm" in the device's local time, as the confirm operation expects. */
export const localStamp = (iso: string): string => {
  const d = new Date(iso);
  return `${dayKey(d)}T${clock(d)}`;
};

export const dayLabel = (iso: string): string => {
  const d = new Date(iso);
  const today = dayKey(new Date());
  const key = dayKey(d);
  if (key === today) return "Today";
  if (key === dayKey(addDay(new Date(), 1))) return "Tomorrow";
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
};

/** True when HH:mm falls inside the quiet window, which may cross midnight. */
export function inQuiet(hm: string, start: string, end: string): boolean {
  if (start === end) return false;
  return start < end ? hm >= start && hm < end : hm >= start || hm < end;
}
