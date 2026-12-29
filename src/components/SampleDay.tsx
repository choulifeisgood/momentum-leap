import { useMemo, useState } from "react";
import { ArrowRight, RotateCcw } from "lucide-react";
import { placeBlocks, type Interval } from "@/lib/schedule";
import { cn } from "@/lib/utils";

// A fixed, invented day in UTC so the server and the browser render the same thing.
const DAY = Date.UTC(2026, 0, 13);
const at = (h: number, m = 0) => DAY + (h * 60 + m) * 60_000;
const hm = (ms: number) => {
  const mins = Math.round((ms - DAY) / 60_000);
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
};
const WORK = { start: "09:00", end: "17:30" };

type Meeting = { id: string; title: string; start: number; end: number };
const MEETINGS: Meeting[] = [
  { id: "standup", title: "Team standup", start: at(9, 30), end: at(9, 45) },
  { id: "client", title: "Client call", start: at(11), end: at(11, 45) },
  { id: "lunch", title: "Lunch", start: at(12, 30), end: at(13, 15) },
  { id: "review", title: "1:1 review", start: at(15), end: at(15, 30) },
];
const TASKS = [
  { id: "deck", title: "Draft investor update", minutes: 90 },
  { id: "pricing", title: "Review pricing page", minutes: 45 },
  { id: "notes", title: "Prep notes for 1:1", minutes: 30 },
  { id: "inbox", title: "Clear inbox", minutes: 30 },
];
// The moment the news arrives, and where the call moves to.
const SLIP_AT = at(10, 30);
const SLIPPED: Meeting = { id: "client", title: "Client call", start: at(13, 30), end: at(14, 15) };

type Row = { id: string; title: string; start: number; end: number; kind: "meeting" | "task"; from?: number; done?: boolean };

function plan(meetings: Meeting[], tasks: typeof TASKS, now: number) {
  const busy: Interval[] = meetings.map((m) => ({ start: m.start, end: m.end, label: m.title }));
  return placeBlocks({ items: tasks.map((t) => ({ id: t.id, minutes: t.minutes })), busy, now, tz: "UTC", work: WORK, days: 1 });
}

export function SampleDay() {
  const [slipped, setSlipped] = useState(false);

  const { rows, changes, cut } = useMemo(() => {
    const before = plan(MEETINGS, TASKS, at(9));
    const beforeBy = new Map(before.map((p) => [p.id, p]));
    const title = (id: string) => TASKS.find((t) => t.id === id)?.title ?? id;

    if (!slipped) {
      const list: Row[] = [
        ...MEETINGS.map((m): Row => ({ ...m, kind: "meeting" })),
        ...before.flatMap((p): Row[] => (p.start != null && p.end != null ? [{ id: p.id, title: title(p.id), start: p.start, end: p.end, kind: "task" }] : [])),
      ];
      return { rows: list.sort((a, b) => a.start - b.start), changes: [] as string[], cut: [] as string[] };
    }

    // Work already finished before the news stays put; everything else is planned again.
    const done = before.filter((p) => p.end != null && p.end <= SLIP_AT);
    const remaining = TASKS.filter((t) => !done.some((d) => d.id === t.id));
    const meetings = MEETINGS.map((m) => (m.id === "client" ? SLIPPED : m));
    const after = plan(meetings, remaining, SLIP_AT);
    const list: Row[] = [
      ...meetings.map((m): Row => (m.id === "client" ? { ...m, kind: "meeting", from: at(11) } : { ...m, kind: "meeting" })),
      ...done.flatMap((p): Row[] => (p.start != null && p.end != null ? [{ id: p.id, title: title(p.id), start: p.start, end: p.end, kind: "task", done: true }] : [])),
    ];
    const moved: string[] = [`Client call moved ${hm(at(11))} → ${hm(SLIPPED.start)}.`];
    const dropped: string[] = [];
    for (const p of after) {
      const old = beforeBy.get(p.id);
      if (p.start == null || p.end == null) {
        dropped.push(title(p.id));
        continue;
      }
      const row: Row = { id: p.id, title: title(p.id), start: p.start, end: p.end, kind: "task" };
      if (old?.start != null && old.start !== p.start) {
        row.from = old.start;
        moved.push(`${title(p.id)} moved ${hm(old.start)} → ${hm(p.start)}.`);
      }
      list.push(row);
    }
    return { rows: list.sort((a, b) => a.start - b.start), changes: moved, cut: dropped };
  }, [slipped]);

  return (
    <div className="rounded-2xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 md:px-5">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-primary">Example · invented sample day</p>
          <p className="mt-0.5 text-sm font-medium">{slipped ? "10:30 — the client call just moved to 13:30" : "09:00 — the day as planned around three meetings"}</p>
        </div>
        {slipped ? (
          <button type="button" onClick={() => setSlipped(false)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 text-sm font-medium hover:bg-muted">
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        ) : (
          <button type="button" onClick={() => setSlipped(true)} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-3.5 text-sm font-medium text-background">
            Slip the client call <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <ol className="divide-y divide-border">
        {rows.map((r) => (
          <li key={`${r.kind}-${r.id}`} className="grid grid-cols-[92px_minmax(0,1fr)] items-baseline gap-3 px-4 py-2.5 md:grid-cols-[110px_minmax(0,1fr)] md:px-5">
            <span className="font-mono text-xs text-muted-foreground">
              {hm(r.start)}–{hm(r.end)}
            </span>
            <span className="min-w-0">
              <span className={cn("text-sm", r.kind === "task" ? "font-medium" : "text-muted-foreground", r.done && "text-muted-foreground line-through")}>{r.title}</span>
              {r.kind === "meeting" && <span className="ml-2 text-[11px] uppercase tracking-wider text-muted-foreground">calendar</span>}
              {r.done && <span className="ml-2 text-[11px] uppercase tracking-wider text-muted-foreground">done</span>}
              {r.from != null && (
                <span className="ml-2 rounded bg-primary-soft px-1.5 py-0.5 text-[11px] font-medium text-primary">was {hm(r.from)}</span>
              )}
            </span>
          </li>
        ))}
      </ol>

      <div className="border-t border-border px-4 py-3 text-sm md:px-5" aria-live="polite">
        {slipped ? (
          <>
            <p className="font-medium">What changed</p>
            <ul className="mt-1 space-y-0.5 text-muted-foreground">
              {changes.map((c) => (
                <li key={c}>{c}</li>
              ))}
              {cut.map((c) => (
                <li key={c}>{c} no longer fits today and is offered for tomorrow.</li>
              ))}
              {changes.length === 1 && cut.length === 0 && <li>Nothing else had to move.</li>}
            </ul>
          </>
        ) : (
          <p className="text-muted-foreground">Four tasks placed in the free time between meetings. Press the button to see the plan react.</p>
        )}
      </div>
    </div>
  );
}
