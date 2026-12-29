import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Download, Check, Copy, Lock, Mail } from "lucide-react";
import { toast } from "sonner";
import { confirmDayPlan, previewDayPlan, type PlanConfirm, type PlanPreview, type PlanPreviewItem } from "@/lib/planDay.functions";
import { replanText } from "@/lib/planDay";
import { buildIcs, buildMailDraft } from "@/lib/ics";
import { addDays, browserTz, localDate } from "@/lib/schedule";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const EXAMPLE = "Board deck 90 min !! by 2pm\nInvestor call 11:00-11:45\nReply to term sheet questions 1h\nLunch 30 min\nPipeline review 45 min optional";
const KIND = { task: "Work", meeting: "Fixed", break: "Break" } as const;
type Block = { key: string; title: string; start: number; end: number };

function dayLabel(date: string) {
  return new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

/** Calendar file and mail draft: built on this device, handed to the user, never sent from here. */
function Exports({ blocks, unfit, tz, date }: { blocks: Block[]; unfit: Array<{ title: string; minutes: number }>; tz: string; date: string }) {
  const [mail, setMail] = useState(false);
  const draft = useMemo(() => buildMailDraft(blocks, unfit, tz, dayLabel(date)), [blocks, unfit, tz, date]);
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  useEffect(() => {
    setSubject(draft.subject);
    setBody(draft.body);
  }, [draft]);

  const download = () => {
    const ics = buildIcs(blocks.map((b) => ({ uid: `${date}-${b.key}-${b.start}`, title: b.title, start: b.start, end: b.end })), Date.now());
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `silicon-plan-${date}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (blocks.length === 0) return null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" className="h-11 md:h-9" onClick={download}>
          <Download className="mr-1.5 h-4 w-4" /> Calendar file
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-11 md:h-9" onClick={() => setMail((v) => !v)}>
          <Mail className="mr-1.5 h-4 w-4" /> Mail draft
        </Button>
      </div>
      {mail && (
        <div className="space-y-2 rounded-xl border border-border p-3">
          <p className="text-xs text-muted-foreground">Review and edit. Nothing is sent from Silicon AI: this opens a draft in your own mail app, where you press send.</p>
          <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="To (optional)" aria-label="To" type="email" />
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject" />
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={7} aria-label="Mail text" className="font-mono text-xs" />
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" className="h-11 md:h-9">
              <a href={`mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}>Open in mail app</a>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 md:h-9"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(`${subject}\n\n${body}`);
                  toast.success("Draft copied.");
                } catch {
                  toast.error("Couldn't copy. Select the text and copy it by hand.");
                }
              }}
            >
              <Copy className="mr-1.5 h-4 w-4" /> Copy
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ item, checked, onCheck }: { item: PlanPreviewItem; checked?: boolean; onCheck?: (v: boolean) => void }) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 py-2.5">
      {onCheck ? (
        <Checkbox checked={checked ?? false} onCheckedChange={(v) => onCheck(v === true)} aria-label={`Include ${item.title}`} className="mt-0.5 h-5 w-5" />
      ) : (
        <AlertTriangle className="mt-0.5 h-4 w-4 text-warning" />
      )}
      <div className="min-w-0">
        <p className="text-sm [overflow-wrap:anywhere]">
          {item.label && <span className="mr-2 font-mono text-[13px] tabular-nums">{item.label}</span>}
          <span className="font-medium">{item.title}</span>
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            {item.fixed && <Lock className="h-3 w-3" />}
            {item.fixed ? "Fixed time" : KIND[item.kind]}
          </span>
          <span>{item.minutes} min</span>
          {item.priority === 1 && <span>Must do</span>}
          {item.priority === 3 && <span>If time allows</span>}
          {item.deadline && <span>Due {item.deadline}</span>}
        </p>
        {item.reason && <p className="mt-0.5 text-xs text-foreground">{item.reason}</p>}
      </div>
    </li>
  );
}

export function PlanDayDialog({ open, onOpenChange, initialText }: { open: boolean; onOpenChange: (v: boolean) => void; initialText?: string }) {
  const tz = browserTz();
  const qc = useQueryClient();
  const previewFn = useServerFn(previewDayPlan);
  const confirmFn = useServerFn(confirmDayPlan);
  const today = localDate(Date.now(), tz);

  const [text, setText] = useState("");
  const [date, setDate] = useState(today);
  const [preview, setPreview] = useState<PlanPreview | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [goal, setGoal] = useState("none");
  const [batchId, setBatchId] = useState("");
  const [result, setResult] = useState<PlanConfirm | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPreview(null);
    setResult(null);
    setError(null);
    setDate(localDate(Date.now(), tz));
    if (initialText) setText(initialText);
  }, [open, tz, initialText]);

  const runPreview = async (t = text, d = date) => {
    if (!t.trim() || working) return;
    setWorking(true);
    setError(null);
    try {
      const p = await previewFn({ data: { text: t, date: d, tz } });
      setPreview(p);
      setResult(null);
      setDate(p.date);
      setPicked(new Set(p.items.filter((i) => i.status === "placed").map((i) => i.key)));
      // A new preview is a new plan: saving it can never collide with an earlier one.
      setBatchId(crypto.randomUUID());
    } catch {
      setError("Couldn't build a preview. Nothing was saved. Try again.");
    } finally {
      setWorking(false);
    }
  };

  const placed = preview?.items.filter((i) => i.status === "placed") ?? [];
  const conflicts = preview?.items.filter((i) => i.status === "conflict") ?? [];
  const unfit = preview?.items.filter((i) => i.status === "unfit") ?? [];
  const chosen = placed.filter((i) => picked.has(i.key));

  const approve = async () => {
    if (!preview || chosen.length === 0 || working) return;
    setWorking(true);
    setError(null);
    try {
      const res = await confirmFn({
        data: {
          batchId,
          tz,
          goalId: goal === "none" ? null : goal,
          items: chosen.flatMap((i) => (i.startIso ? [{ key: i.key, title: i.title, minutes: i.minutes, startIso: i.startIso, kind: i.kind }] : [])),
        },
      });
      setResult(res);
      for (const key of ["tasks", "dash-tasks", "coach-home", "planned-blocks", "missed-tasks"]) qc.invalidateQueries({ queryKey: [key] });
    } catch {
      setError("The plan could not be saved, so nothing was added to your schedule. Approving again will not create duplicates.");
    } finally {
      setWorking(false);
    }
  };

  const leftover = [...unfit, ...(result ? placed.filter((p) => !p.fixed && result.rejected.some((r) => r.key === p.key)) : [])];
  const replan = (nextDay: boolean) => {
    const t = replanText(leftover);
    const d = nextDay ? addDays(date, 1) : date;
    setText(t);
    setDate(d);
    void runPreview(t, d);
  };

  const blocks = (list: Array<{ key: string; title: string; startIso: string | null; endIso: string | null }>): Block[] =>
    list.flatMap((i) => (i.startIso && i.endIso ? [{ key: i.key, title: i.title, start: Date.parse(i.startIso), end: Date.parse(i.endIso) }] : []));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] max-w-xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Plan day</DialogTitle>
          <DialogDescription>
            {result
              ? "Saved to your schedule."
              : preview
                ? `Preview for ${dayLabel(preview.date)}. Nothing is saved until you approve.`
                : "One line per item. Add a length, a deadline, a priority, or a fixed time."}
          </DialogDescription>
        </DialogHeader>

        {error && (
          <p role="alert" className="rounded-lg border border-destructive/40 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        {!preview && (
          <div className="space-y-3">
            <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} placeholder={EXAMPLE} aria-label="What has to happen" className="text-base md:text-sm" />
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-sm text-muted-foreground" htmlFor="plan-date">
                Day
              </label>
              <Input id="plan-date" type="date" value={date} min={today} max={addDays(today, 7)} onChange={(e) => setDate(e.target.value || today)} className="h-11 w-auto md:h-9" />
              <Button type="button" variant="ghost" size="sm" className="h-11 md:h-9" onClick={() => setText(EXAMPLE)}>
                Use an example
              </Button>
            </div>
            <Button type="button" className="h-11 w-full" disabled={!text.trim() || working} onClick={() => runPreview()}>
              {working ? "Checking your availability…" : "Preview plan"}
            </Button>
          </div>
        )}

        {preview && !result && (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Working hours {preview.work.start}–{preview.work.end} ({preview.tz}).{" "}
              {!preview.calendarConnected
                ? "Google Calendar isn't connected, so only blocks already planned here were checked."
                : preview.calendarUnchecked
                  ? "Google Calendar couldn't be read just now, so these times are not checked against it."
                  : `Checked against ${preview.calendarEvents} Google Calendar event(s) that day and the blocks already planned here.`}
            </p>

            {placed.length > 0 && (
              <section>
                <h3 className="text-sm font-semibold">Fits ({placed.length})</h3>
                <ul className="divide-y divide-border">
                  {placed.map((i) => (
                    <Row
                      key={i.key}
                      item={i}
                      checked={picked.has(i.key)}
                      onCheck={(v) =>
                        setPicked((prev) => {
                          const next = new Set(prev);
                          if (v) next.add(i.key);
                          else next.delete(i.key);
                          return next;
                        })
                      }
                    />
                  ))}
                </ul>
              </section>
            )}
            {conflicts.length > 0 && (
              <section>
                <h3 className="text-sm font-semibold">Clashes with a commitment ({conflicts.length})</h3>
                <p className="text-xs text-muted-foreground">These fixed times were left where you put them and will not be saved. Other work was planned around them.</p>
                <ul className="divide-y divide-border">
                  {conflicts.map((i) => (
                    <Row key={i.key} item={i} />
                  ))}
                </ul>
              </section>
            )}
            {unfit.length > 0 && (
              <section>
                <h3 className="text-sm font-semibold">Did not fit ({unfit.length})</h3>
                <ul className="divide-y divide-border">
                  {unfit.map((i) => (
                    <Row key={i.key} item={i} />
                  ))}
                </ul>
                <Button type="button" variant="outline" size="sm" className="mt-1 h-11 md:h-9" disabled={working} onClick={() => replan(true)}>
                  Try these on {dayLabel(addDays(date, 1))}
                </Button>
              </section>
            )}
            {preview.items.length === 0 && <p className="text-sm text-muted-foreground">Nothing could be read from that text. Go back and write one item per line.</p>}

            {preview.goals.length > 0 && chosen.some((i) => i.kind === "task") && (
              <div className="space-y-1">
                <label className="text-sm font-medium" htmlFor="plan-goal">
                  Link the work to a goal
                </label>
                <Select value={goal} onValueChange={setGoal}>
                  <SelectTrigger id="plan-goal" className="h-11 md:h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No goal</SelectItem>
                    {preview.goals.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <Exports blocks={blocks(chosen)} unfit={unfit} tz={preview.tz} date={preview.date} />

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="ghost" className="h-11" onClick={() => setPreview(null)}>
                Back to edit
              </Button>
              <Button type="button" className="h-11" disabled={chosen.length === 0 || working} onClick={approve}>
                {working ? "Rechecking and saving…" : `Approve and save ${chosen.length} block${chosen.length === 1 ? "" : "s"}`}
              </Button>
            </div>
          </div>
        )}

        {preview && result && (
          <div className="space-y-4">
            <section>
              <h3 className="text-sm font-semibold">
                {result.repeated ? "Already saved — nothing was added twice" : `Saved ${result.saved.length} block${result.saved.length === 1 ? "" : "s"}`}
              </h3>
              <ul className="mt-1 space-y-1">
                {[...result.saved]
                  .sort((a, b) => a.startIso.localeCompare(b.startIso))
                  .map((s) => (
                    <li key={s.key} className="flex items-start gap-2 text-sm">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                      <span className="[overflow-wrap:anywhere]">
                        <span className="mr-2 font-mono text-[13px]">{placed.find((p) => p.key === s.key)?.label}</span>
                        {s.title}
                      </span>
                    </li>
                  ))}
              </ul>
            </section>
            {result.rejected.length > 0 && (
              <section>
                <h3 className="text-sm font-semibold">Not saved: your availability changed ({result.rejected.length})</h3>
                <p className="text-xs text-muted-foreground">Fixed commitments are never moved by replan. Change their time explicitly in the original text if needed.</p>
                <ul className="mt-1 space-y-1 text-sm">
                  {result.rejected.map((r) => (
                    <li key={r.key}>
                      <span className="font-medium">{r.title}</span> <span className="text-muted-foreground">— {r.reason}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <p className="text-xs text-muted-foreground">
              These blocks are in Silicon AI only. Nothing was added to Google Calendar
              {result.calendarUnchecked ? ", and Google Calendar could not be read during the final check" : ""}. Use the calendar file below, or add a block to Google from Schedule.
            </p>
            <Exports blocks={blocks(result.saved)} unfit={unfit} tz={preview.tz} date={preview.date} />
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              {leftover.length > 0 && (
                <Button type="button" variant="outline" className="h-11" disabled={working} onClick={() => replan(false)}>
                  Replan the {leftover.length} left over
                </Button>
              )}
              <Button asChild className="h-11">
                <Link to="/tasks" search={{ day: preview.date }} onClick={() => onOpenChange(false)}>
                  Open Schedule
                </Link>
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
