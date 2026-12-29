import { useMemo, useState } from "react";
import { ArrowRight, Lock, RotateCcw } from "lucide-react";
import { placeBlocks, type Interval } from "@/lib/schedule";
import { cn } from "@/lib/utils";

// A fixed, invented afternoon in UTC so the server and the browser render the same thing.
const DAY = Date.UTC(2027, 0, 12);
const at = (h: number, m = 0) => DAY + (h * 60 + m) * 60_000;
const hm = (ms: number) => {
  const mins = Math.round((ms - DAY) / 60_000);
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
};
const WORK = { start: "13:00", end: "18:00" };

type Fixed = { id: string; title: string; start: number; end: number };
const INVESTOR: Fixed = { id: "investor", title: "Investor meeting", start: at(13), end: at(14) };
const DEMO: Fixed = { id: "demo", title: "Customer demo", start: at(15, 30), end: at(16, 15) };
const TASKS = [
  { id: "proposal", title: "Write the proposal", minutes: 75 },
  { id: "followup", title: "Send investor follow-up", minutes: 20 },
  { id: "pipeline", title: "Pipeline review", minutes: 45 },
];
const OVERRUN = 30 * 60_000;

type Row = { id: string; title: string; start: number; end: number; fixed: boolean; from?: number; note?: string };

function plan(fixed: Fixed[], now: number) {
  const busy: Interval[] = fixed.map((m) => ({ start: m.start, end: m.end, label: m.title }));
  return placeBlocks({ items: TASKS.map((t) => ({ id: t.id, minutes: t.minutes })), busy, now, tz: "UTC", work: WORK, days: 1 });
}

export function SampleDay() {
  const [late, setLate] = useState(false);

  const { rows, changes, cut } = useMemo(() => {
    const before = plan([INVESTOR, DEMO], at(13));
    const beforeBy = new Map(before.map((p) => [p.id, p]));
    const title = (id: string) => TASKS.find((t) => t.id === id)?.title ?? id;
    const investor = late ? { ...INVESTOR, end: INVESTOR.end + OVERRUN } : INVESTOR;
    const placed = late ? plan([investor, DEMO], investor.end) : before;

    const list: Row[] = [
      { ...investor, fixed: true, ...(late ? { note: `ended ${hm(investor.end)}, not ${hm(INVESTOR.end)}` } : {}) },
      { ...DEMO, fixed: true },
    ];
    const moved: string[] = [];
    const dropped: string[] = [];
    for (const p of placed) {
      const old = beforeBy.get(p.id);
      if (p.start == null || p.end == null) {
        dropped.push(title(p.id));
        continue;
      }
      const row: Row = { id: p.id, title: title(p.id), start: p.start, end: p.end, fixed: false };
      if (late && old?.start != null && old.start !== p.start) {
        row.from = old.start;
        moved.push(`${title(p.id)} moved ${hm(old.start)} → ${hm(p.start)}.`);
      }
      list.push(row);
    }
    return { rows: list.sort((a, b) => a.start - b.start), changes: moved, cut: dropped };
  }, [late]);

  return (
    <div className="rounded-2xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 md:px-5">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wider text-primary">Example · invented afternoon</p>
          <p className="mt-0.5 text-sm font-medium">{late ? "14:30 — the investor meeting just ended, 30 minutes late" : "13:00 — the afternoon as approved"}</p>
        </div>
        {late ? (
          <button type="button" onClick={() => setLate(false)} className="inline-flex h-11 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-medium hover:bg-muted">
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        ) : (
          <button type="button" onClick={() => setLate(true)} className="inline-flex h-11 items-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-medium text-background">
            Meeting runs 30 min over <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <ol className="divide-y divide-border">
        {rows.map((r) => (
          <li key={r.id} className="grid grid-cols-[92px_minmax(0,1fr)] items-baseline gap-3 px-4 py-2.5 md:grid-cols-[110px_minmax(0,1fr)] md:px-5">
            <span className="font-mono text-xs text-muted-foreground">
              {hm(r.start)}–{hm(r.end)}
            </span>
            <span className="min-w-0">
              <span className={cn("text-sm", r.fixed ? "text-muted-foreground" : "font-medium")}>{r.title}</span>
              {r.fixed && (
                <span className="ml-2 inline-flex items-center gap-1 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <Lock className="h-3 w-3" /> fixed
                </span>
              )}
              {r.note && <span className="ml-2 rounded bg-primary-soft px-1.5 py-0.5 text-[11px] font-medium text-primary">{r.note}</span>}
              {r.from != null && <span className="ml-2 rounded bg-primary-soft px-1.5 py-0.5 text-[11px] font-medium text-primary">was {hm(r.from)}</span>}
            </span>
          </li>
        ))}
      </ol>

      <div className="border-t border-border px-4 py-3 text-sm md:px-5" aria-live="polite">
        {late ? (
          <>
            <p className="font-medium">What changed</p>
            <ul className="mt-1 space-y-0.5 text-muted-foreground">
              {changes.map((c) => (
                <li key={c}>{c}</li>
              ))}
              <li>Customer demo stayed at {hm(DEMO.start)}: fixed commitments are never moved.</li>
              {cut.map((c) => (
                <li key={c}>{c} no longer fits this afternoon and is offered for tomorrow.</li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-muted-foreground">Three blocks of work around two fixed commitments. Press the button to see the plan react.</p>
        )}
      </div>
    </div>
  );
}
