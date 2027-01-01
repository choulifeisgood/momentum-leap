import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { createGoogleEvent, listGoogleCalendars, updateGoogleEvent } from "@/lib/gcal.functions";
import { changeLines, checkEvent, inputFromEvent, type EventInput, type GEvent } from "@/lib/gcal";
import { browserTz, localDateTime } from "@/lib/schedule";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const CAL_STATE_TEXT: Record<string, string> = {
  none: "Google Calendar is not connected for your account. Nothing was changed.",
  reconnect: "Your Google Calendar access needs to be renewed. Reconnect on the Calendar page. Nothing was changed.",
  denied: "Google does not let your account change this. Nothing was changed.",
  changed: "This event was changed somewhere else after you opened it. Reload and check it before trying again. Nothing was changed.",
  gone: "This event no longer exists in Google Calendar. Nothing was changed.",
  invalid: "Google Calendar did not accept the details. Nothing was changed.",
  error: "Google Calendar could not be reached. Nothing was changed.",
};

const selectClass = "min-h-11 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm";

/** Create or edit one Google Calendar event. The change is shown in words and written only when the person confirms it. */
export function CalendarEventDialog({ open, onOpenChange, event, prefill, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; event?: GEvent | null; prefill?: Partial<EventInput> | null; onDone?: () => void }) {
  const qc = useQueryClient();
  const calsFn = useServerFn(listGoogleCalendars);
  const createFn = useServerFn(createGoogleEvent);
  const updateFn = useServerFn(updateGoogleEvent);
  const cals = useQuery({ queryKey: ["gcal-calendars"], queryFn: () => calsFn(), enabled: open, staleTime: 60_000 });
  const writable = useMemo(() => (cals.data?.calendars ?? []).filter((c) => c.canWrite), [cals.data]);

  const [f, setF] = useState<EventInput | null>(null);
  const [calendarId, setCalendarId] = useState("");
  const [notify, setNotify] = useState(false);
  const [requestId, setRequestId] = useState("");
  const [step, setStep] = useState<"edit" | "confirm">("edit");
  const [problems, setProblems] = useState<string[]>([]);
  const [clashes, setClashes] = useState<Array<{ title: string; when: string }>>([]);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const tz = browserTz();
    const start = Math.ceil((Date.now() + 15 * 60_000) / 1_800_000) * 1_800_000;
    setF(event ? inputFromEvent(event, tz) : { title: "", startLocal: localDateTime(start, tz), endLocal: localDateTime(start + 3_600_000, tz), tz, location: "", notes: "", guests: "", repeat: "none", repeatCount: 4, ...prefill });
    setCalendarId(event?.calendarId ?? "");
    setNotify(false);
    // One id per opened form: pressing confirm twice, or a retry after a dropped reply, cannot create a second event.
    setRequestId(crypto.randomUUID());
    setStep("edit");
    setProblems([]);
    setClashes([]);
    setNote(null);
  }, [open, event, prefill]);

  useEffect(() => {
    if (!calendarId && writable.length) setCalendarId((writable.find((c) => c.primary) ?? writable[0])?.id ?? "");
  }, [writable, calendarId]);

  if (!f) return null;
  const set = <K extends keyof EventInput>(k: K, v: EventInput[K]) => {
    setF({ ...f, [k]: v });
    setClashes([]);
  };
  const checked = checkEvent(event ? { ...f, repeat: "none", repeatCount: 0 } : f);
  const lines = checked.ok ? changeLines(event ?? null, checked.event, notify) : [];
  const nothingChanged = !!event && lines.filter((l) => !/^Guests will|^Google will/.test(l)).length === 0;
  const hasGuests = f.guests.trim().length > 0 || (event?.guests.some((g) => !g.self) ?? false);
  const calendarName = (cals.data?.calendars ?? []).find((c) => c.id === calendarId)?.name ?? "your calendar";
  const state = cals.data?.state;

  const review = () => {
    if (!checked.ok) return void setProblems(checked.problems);
    setProblems([]);
    setNote(null);
    setStep("confirm");
  };

  const write = async (allowOverlap: boolean) => {
    setBusy(true);
    setNote(null);
    try {
      const r = event
        ? await updateFn({ data: { calendarId, eventId: event.id, etag: event.etag, input: f, notify, allowOverlap, confirmed: true } })
        : await createFn({ data: { calendarId, input: f, requestId, notify, allowOverlap, confirmed: true } });
      if (r.state === "clash") return void setClashes(r.clashes);
      if (r.state !== "ok") {
        setProblems(r.problems);
        setNote(r.problems.length ? null : (CAL_STATE_TEXT[r.state] ?? CAL_STATE_TEXT["error"] ?? ""));
        if (r.state === "invalid") setStep("edit");
        return;
      }
      await qc.invalidateQueries({ queryKey: ["gcal-events"] });
      toast.success(event ? "Event updated in Google Calendar." : r.existed ? "That event was already created." : `Event created in ${calendarName}.`);
      onDone?.();
      onOpenChange(false);
    } catch {
      setNote(event ? "The connection dropped. Reload the calendar to see whether the change was made before trying again." : "The connection dropped. You can press confirm again: the same event will not be created twice.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{step === "confirm" ? (event ? "Confirm this change" : "Confirm this event") : event ? "Edit calendar event" : "Add to Google Calendar"}</DialogTitle>
          <DialogDescription>
            {step === "confirm" ? `This is exactly what will be written to ${calendarName}. Nothing else on the event is touched.` : "Nothing is written to Google Calendar until you review the change and confirm it."}
          </DialogDescription>
        </DialogHeader>

        {cals.isPending ? (
          <div className="h-32 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" aria-label="Loading" />
        ) : state !== "ok" ? (
          <div className="space-y-3 text-sm">
            <p role="alert">{state === "none" ? "Google Calendar is not connected for your account." : (CAL_STATE_TEXT[state ?? "error"] ?? CAL_STATE_TEXT["error"])}</p>
            <p className="text-muted-foreground">You can still keep this as a private block in Silicon AI with Plan day, and add it to Google later.</p>
            <Button asChild className="min-h-11">
              <Link to="/calendar" onClick={() => onOpenChange(false)}>
                {state === "none" ? "Connect Google Calendar" : "Open Calendar"}
              </Link>
            </Button>
          </div>
        ) : writable.length === 0 ? (
          <p role="alert" className="text-sm">
            Your Google account has no calendar you are allowed to change.
          </p>
        ) : step === "edit" ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              review();
            }}
          >
            {!event && (
              <div>
                <Label htmlFor="ce-cal">Calendar</Label>
                <select id="ce-cal" className={selectClass} value={calendarId} onChange={(e) => setCalendarId(e.target.value)}>
                  {writable.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.primary ? " (main)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <Label htmlFor="ce-title">Title</Label>
              <Input id="ce-title" className="min-h-11" value={f.title} maxLength={200} onChange={(e) => set("title", e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="ce-start">Starts</Label>
                <Input id="ce-start" type="datetime-local" className="min-h-11" value={f.startLocal} onChange={(e) => set("startLocal", e.target.value)} />
              </div>
              <div>
                <Label htmlFor="ce-end">Ends</Label>
                <Input id="ce-end" type="datetime-local" className="min-h-11" value={f.endLocal} onChange={(e) => set("endLocal", e.target.value)} />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Times are in {f.tz}.{event?.allDay ? " This is an all-day event; saving a time makes it a timed event." : ""}</p>
            <div>
              <Label htmlFor="ce-where">Location (optional)</Label>
              <Input id="ce-where" className="min-h-11" value={f.location} maxLength={300} onChange={(e) => set("location", e.target.value)} />
            </div>
            <div>
              <Label htmlFor="ce-guests">Guests (optional)</Label>
              <Input id="ce-guests" className="min-h-11" value={f.guests} onChange={(e) => set("guests", e.target.value)} placeholder="name@company.com, another@company.com" autoComplete="off" />
            </div>
            {hasGuests && (
              <label className="flex min-h-11 items-start gap-2 text-sm">
                <Checkbox checked={notify} onCheckedChange={(v) => setNotify(v === true)} className="mt-0.5" />
                <span>Have Google email the guests about this. Left unticked, nobody is emailed, but the event still appears on guests' calendars.</span>
              </label>
            )}
            {!event && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="ce-repeat">Repeats</Label>
                  <select id="ce-repeat" className={selectClass} value={f.repeat} onChange={(e) => set("repeat", e.target.value as EventInput["repeat"])}>
                    <option value="none">Does not repeat</option>
                    <option value="daily">Every day</option>
                    <option value="weekly">Every week</option>
                    <option value="monthly">Every month</option>
                  </select>
                </div>
                {f.repeat !== "none" && (
                  <div>
                    <Label htmlFor="ce-count">Number of times</Label>
                    <Input id="ce-count" type="number" min={2} max={100} className="min-h-11" value={f.repeatCount} onChange={(e) => set("repeatCount", Number(e.target.value))} />
                  </div>
                )}
              </div>
            )}
            {event?.recurring && <p className="text-xs text-muted-foreground">This is one occurrence of a repeating event. Your edit changes only this occurrence.</p>}
            <div>
              <Label htmlFor="ce-notes">Notes (optional)</Label>
              <Textarea id="ce-notes" rows={3} value={f.notes} maxLength={2000} onChange={(e) => set("notes", e.target.value)} />
            </div>
            {problems.length > 0 && (
              <ul role="alert" className="list-disc space-y-1 pl-5 text-sm text-destructive">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            <Button type="submit" className="min-h-11" disabled={nothingChanged}>
              {nothingChanged ? "No changes yet" : "Review"}
            </Button>
          </form>
        ) : (
          <div className="space-y-3 text-sm">
            <ul className="space-y-1 rounded-lg bg-muted p-3">
              {lines.map((l) => (
                <li key={l} className="break-words">
                  {l}
                </li>
              ))}
            </ul>
            {clashes.length > 0 && (
              <div role="alert" className="rounded-lg border border-destructive/40 p-3">
                <p className="font-medium">This overlaps {clashes.length === 1 ? "another event" : `${clashes.length} other events`}. Nothing was written.</p>
                <ul className="mt-1 list-disc pl-5">
                  {clashes.map((c) => (
                    <li key={`${c.title}${c.when}`}>
                      {c.title} · {c.when}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {problems.length > 0 && (
              <ul role="alert" className="list-disc space-y-1 pl-5 text-destructive">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            {note && <p role="alert">{note}</p>}
            <div className="flex flex-wrap gap-2">
              {clashes.length > 0 ? (
                <Button className="min-h-11" variant="destructive" disabled={busy} onClick={() => void write(true)}>
                  {busy ? "Working…" : event ? "Move it anyway" : "Create it anyway"}
                </Button>
              ) : (
                <Button className="min-h-11" disabled={busy} onClick={() => void write(false)}>
                  {busy ? "Working…" : event ? "Confirm change" : "Confirm and create"}
                </Button>
              )}
              <Button className="min-h-11" variant="outline" disabled={busy} onClick={() => setStep("edit")}>
                Back to edit
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
