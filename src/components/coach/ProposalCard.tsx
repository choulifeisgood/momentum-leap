import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, CalendarPlus, Check, Clock, Flag, ListTodo, Loader2, X } from "lucide-react";
import { confirmProposal, dismissProposal, pushTaskToGoogle } from "@/lib/coach.functions";
import type { Proposal } from "@/lib/coachTypes";
import { browserTz, localDateTime } from "@/lib/schedule";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const field =
  "h-9 w-full min-w-0 rounded-md border border-input bg-background px-2.5 text-sm outline-hidden focus:border-ring disabled:opacity-60";

function whenLabel(iso: string, minutes: number | undefined) {
  const start = new Date(iso);
  const end = new Date(start.getTime() + (minutes ?? 30) * 60_000);
  const day = start.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const t = (d: Date) => d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return `${day}, ${t(start)}–${t(end)}`;
}

/**
 * A suggestion from the coach. Nothing is saved until the user presses Save,
 * and every field can be edited first.
 */
export function ProposalCard({
  messageId,
  proposal,
  calendarConnected,
  onChange,
}: {
  messageId: string;
  proposal: Proposal;
  calendarConnected: boolean;
  onChange: (p: Proposal) => void;
}) {
  const tz = browserTz();
  const qc = useQueryClient();
  const confirmFn = useServerFn(confirmProposal);
  const dismissFn = useServerFn(dismissProposal);
  const googleFn = useServerFn(pushTaskToGoogle);

  const [title, setTitle] = useState(proposal.title);
  const [minutes, setMinutes] = useState(String(proposal.minutes ?? 30));
  const [startLocal, setStartLocal] = useState(proposal.start ? localDateTime(Date.parse(proposal.start), tz) : "");
  const [date, setDate] = useState(proposal.date ?? "");
  const [deadline, setDeadline] = useState(proposal.deadline ?? "");
  const [metric, setMetric] = useState(proposal.success_metric ?? "");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{ message: string; suggestion: string | null } | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [google, setGoogle] = useState<{ busy: boolean; done: boolean; message: string | null }>({ busy: false, done: false, message: null });

  const isGoal = proposal.type === "goal";
  const Icon = isGoal ? Flag : proposal.start || startLocal ? CalendarClock : ListTodo;
  const kind = isGoal ? "Goal" : proposal.task_id ? "Schedule existing task" : startLocal ? "Time block" : "Task";

  if (proposal.status === "dismissed") {
    return <div className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">Dismissed: {proposal.title}</div>;
  }

  if (proposal.status === "saved") {
    return (
      <div className="rounded-xl border border-border bg-card px-3.5 py-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-success text-success-foreground">
            <Check className="h-3 w-3" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{proposal.title}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {isGoal ? (
                <>
                  Saved to{" "}
                  <Link to="/goals" className="font-medium text-primary">
                    Goals
                  </Link>
                  {proposal.deadline ? ` · due ${proposal.deadline}` : ""}
                </>
              ) : (
                <>
                  Saved to{" "}
                  <Link to="/tasks" className="font-medium text-primary">
                    Today
                  </Link>
                  {proposal.start ? ` · ${whenLabel(proposal.start, proposal.minutes)}` : proposal.date ? ` · ${proposal.date}, no set time` : ""}
                </>
              )}
            </p>
            {savedNote && <p className="mt-1 text-xs text-muted-foreground">{savedNote}</p>}
            {!isGoal && proposal.start && proposal.saved_id && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                {google.done ? (
                  <span className="inline-flex items-center gap-1 font-medium text-success">
                    <Check className="h-3.5 w-3.5" /> {google.message}
                  </span>
                ) : calendarConnected ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      disabled={google.busy}
                      onClick={async () => {
                        setGoogle({ busy: true, done: false, message: null });
                        try {
                          const res = await googleFn({ data: { taskId: proposal.saved_id ?? "" } });
                          setGoogle({ busy: false, done: res.ok, message: res.message });
                        } catch {
                          setGoogle({ busy: false, done: false, message: "Couldn't reach Google Calendar. Nothing was added." });
                        }
                      }}
                    >
                      {google.busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <CalendarPlus className="mr-1 h-3.5 w-3.5" />}
                      Add to Google Calendar
                    </Button>
                    <span className="text-muted-foreground">{google.message ?? "Not on Google Calendar yet."}</span>
                  </>
                ) : (
                  <span className="text-muted-foreground">Saved here only — not added to Google Calendar.</span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  async function save(overrideStart?: string) {
    const useStart = overrideStart ?? startLocal;
    setSaving(true);
    setProblem(null);
    try {
      const res = await confirmFn({
        data: {
          messageId,
          proposalId: proposal.id,
          tz,
          edit: isGoal
            ? { title, deadline: deadline || null, success_metric: metric, ...(proposal.why ? { why: proposal.why } : {}) }
            : { title, minutes: Number(minutes) || 30, startLocal: useStart || null, ...(date ? { date } : {}) },
        },
      });
      if (res.ok) {
        if (res.calendarUnchecked) setSavedNote("Google Calendar couldn't be read, so this time was not checked against it.");
        onChange(res.proposal);
        qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "conversations" });
      } else {
        setProblem({ message: res.message, suggestion: res.suggestionLocal });
      }
    } catch {
      setProblem({ message: "Couldn't save. Check your connection and try again — retrying won't create a duplicate.", suggestion: null });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card px-3.5 py-3">
      <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        <Icon className="h-3.5 w-3.5 text-primary" />
        Proposed · {kind}
      </div>

      <input className={cn(field, "font-medium")} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} aria-label="Title" disabled={saving} />

      {isGoal ? (
        <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_170px]">
          <input className={field} value={metric} onChange={(e) => setMetric(e.target.value)} placeholder="How you'll know it's done (optional)" aria-label="Success measure" disabled={saving} />
          <input className={field} type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} aria-label="Deadline" disabled={saving} />
        </div>
      ) : (
        <div className="mt-2 grid grid-cols-[96px_minmax(0,1fr)] gap-2">
          <label className="relative block">
            <Clock className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <input className={cn(field, "pl-8")} type="number" min={5} max={480} step={5} value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-label="Minutes" disabled={saving} />
          </label>
          {startLocal ? (
            <div className="flex min-w-0 gap-1.5">
              <input className={field} type="datetime-local" value={startLocal} onChange={(e) => setStartLocal(e.target.value)} aria-label="Start time" disabled={saving} />
              <button type="button" className="shrink-0 rounded-md px-2 text-xs text-muted-foreground hover:text-foreground" onClick={() => setStartLocal("")} disabled={saving}>
                No time
              </button>
            </div>
          ) : (
            <div className="flex min-w-0 gap-1.5">
              <input className={field} type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Day" disabled={saving} />
              <button
                type="button"
                className="shrink-0 rounded-md px-2 text-xs font-medium text-primary"
                disabled={saving}
                onClick={() => setStartLocal(localDateTime(Math.ceil((Date.now() + 5 * 60_000) / 900_000) * 900_000, tz))}
              >
                Add time
              </button>
            </div>
          )}
        </div>
      )}

      {proposal.why && <p className="mt-2 text-xs text-muted-foreground">{proposal.why}</p>}
      {proposal.note && !problem && <p className="mt-2 text-xs text-muted-foreground">{proposal.note}</p>}
      {problem && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {problem.message}{" "}
          {problem.suggestion && (
            <button
              type="button"
              className="font-medium text-primary underline underline-offset-2"
              onClick={() => {
                setStartLocal(problem.suggestion ?? "");
                setProblem(null);
              }}
            >
              Use next free slot ({problem.suggestion.slice(11)})
            </button>
          )}
        </p>
      )}

      <div className="mt-3 flex items-center gap-2">
        <Button type="button" size="sm" className="h-8" disabled={saving || !title.trim()} onClick={() => save()}>
          {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1.5 h-3.5 w-3.5" />}
          {saving ? "Saving…" : isGoal ? "Save goal" : proposal.task_id ? "Save time" : "Save"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-8 text-muted-foreground"
          disabled={saving}
          onClick={async () => {
            onChange({ ...proposal, status: "dismissed" });
            try {
              await dismissFn({ data: { messageId, proposalId: proposal.id } });
            } catch {
              // the card is only hidden locally if this fails
            }
          }}
        >
          <X className="mr-1 h-3.5 w-3.5" /> Dismiss
        </Button>
        <span className="ml-auto hidden text-[11px] text-muted-foreground sm:inline">Not saved yet</span>
      </div>
    </div>
  );
}
