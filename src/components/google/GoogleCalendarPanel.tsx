import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { cancelGoogleEvent, listGoogleEvents } from "@/lib/gcal.functions";
import { whenText, type GEvent } from "@/lib/gcal";
import { addDays, browserTz, localDate, zonedToUtc } from "@/lib/schedule";
import { CAL_STATE_TEXT, CalendarEventDialog } from "@/components/google/CalendarEventDialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const PICK_KEY = "silicon.calendar.selected";

/** The person's real Google calendars and events, with add, edit and cancel that each need a confirmation. */
export function GoogleCalendarPanel() {
  const qc = useQueryClient();
  const listFn = useServerFn(listGoogleEvents);
  const cancelFn = useServerFn(cancelGoogleEvent);
  const [tz, setTz] = useState("UTC");
  const [from, setFrom] = useState("");
  const [days, setDays] = useState(7);
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [editing, setEditing] = useState<GEvent | null>(null);
  const [adding, setAdding] = useState(false);
  const [cancelling, setCancelling] = useState<GEvent | null>(null);
  const [series, setSeries] = useState(false);
  const [notify, setNotify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cancelNote, setCancelNote] = useState<string | null>(null);

  useEffect(() => {
    const zone = browserTz();
    setTz(zone);
    setFrom(localDate(Date.now(), zone));
    try {
      const saved = JSON.parse(window.localStorage.getItem(PICK_KEY) ?? "[]") as unknown;
      if (Array.isArray(saved)) setPicked(saved.filter((x): x is string => typeof x === "string").slice(0, 12));
    } catch {
      /* no saved selection */
    }
  }, []);

  const fromMs = from ? zonedToUtc(from, "00:00", tz) : 0;
  const toMs = from ? zonedToUtc(addDays(from, days), "00:00", tz) : 0;
  const events = useQuery({
    queryKey: ["gcal-events", picked, fromMs, toMs, q],
    enabled: !!from,
    queryFn: () => listFn({ data: { calendarIds: picked, fromMs, toMs, q } }),
  });
  const d = events.data;
  const calendars = d?.calendars ?? [];
  const shown = picked.length ? picked : calendars.filter((c) => c.primary).map((c) => c.id);
  const nameOf = (id: string) => calendars.find((c) => c.id === id)?.name ?? "Calendar";

  const toggle = (id: string, on: boolean) => {
    const next = on ? [...new Set([...shown, id])] : shown.filter((x) => x !== id);
    setPicked(next);
    window.localStorage.setItem(PICK_KEY, JSON.stringify(next));
  };

  const doCancel = async () => {
    if (!cancelling) return;
    setBusy(true);
    setCancelNote(null);
    try {
      const r = await cancelFn({ data: { calendarId: cancelling.calendarId, eventId: cancelling.id, etag: cancelling.etag, series, notify, confirmed: true } });
      if (r.state !== "ok" && r.state !== "gone") return void setCancelNote(r.problems[0] ?? CAL_STATE_TEXT[r.state] ?? CAL_STATE_TEXT["error"] ?? "");
      toast.success(r.state === "gone" ? "That event was already cancelled." : series ? "The whole series was cancelled in Google Calendar." : "Event cancelled in Google Calendar.");
      setCancelling(null);
      await qc.invalidateQueries({ queryKey: ["gcal-events"] });
    } catch {
      setCancelNote("The connection dropped. Reload the calendar to see whether it was cancelled before trying again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="gcal-heading" className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="gcal-heading" className="text-lg font-semibold">
          Your Google Calendar
        </h2>
        <Button className="min-h-11 md:min-h-9" onClick={() => setAdding(true)}>
          Add event
        </Button>
      </div>

      <form
        className="mt-3 grid gap-3 sm:grid-cols-[auto_auto_minmax(0,1fr)_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(typed.trim());
        }}
      >
        <div>
          <Label htmlFor="gc-from">From</Label>
          <Input id="gc-from" type="date" className="min-h-11" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="gc-days">Show</Label>
          <select id="gc-days" className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={1}>1 day</option>
            <option value={7}>7 days</option>
            <option value={30}>30 days</option>
          </select>
        </div>
        <div>
          <Label htmlFor="gc-q">Search these dates</Label>
          <Input id="gc-q" className="min-h-11" value={typed} maxLength={120} onChange={(e) => setTyped(e.target.value)} placeholder="Title, guest or place" />
        </div>
        <Button type="submit" variant="outline" className="min-h-11">
          Search
        </Button>
      </form>

      {calendars.length > 0 && (
        <fieldset className="mt-3">
          <legend className="text-sm font-medium">Calendars shown</legend>
          <div className="mt-1 flex flex-wrap gap-x-4">
            {calendars.map((c) => (
              <label key={c.id} className="flex min-h-11 items-center gap-2 text-sm">
                <Checkbox checked={shown.includes(c.id)} onCheckedChange={(v) => toggle(c.id, v === true)} />
                <span>
                  {c.name}
                  {!c.canWrite && <span className="text-muted-foreground"> (view only)</span>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="mt-3" aria-live="polite">
        {events.isPending ? (
          <div className="space-y-2" aria-label="Loading events">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
            ))}
          </div>
        ) : events.isError || !d || d.state !== "ok" ? (
          <div className="rounded-lg border border-border p-4 text-sm">
            <p role="alert">{(CAL_STATE_TEXT[d?.state ?? "error"] ?? "").replace(" Nothing was changed.", "") || "Google Calendar could not be reached."}</p>
            <Button variant="outline" size="sm" className="mt-3 min-h-11 md:min-h-9" onClick={() => events.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <>
            {d.unavailable.length > 0 && <p role="alert" className="mb-2 text-sm">Could not load: {d.unavailable.join(", ")}. The other calendars are shown.</p>}
            {d.events.length === 0 ? (
              <p className="rounded-lg border border-border p-4 text-sm text-muted-foreground">{q ? "No events match that search in these dates." : "No events in these dates."}</p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {d.events.map((e) => (
                  <li key={`${e.calendarId}:${e.id}`} className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                    <div className="min-w-0 text-sm">
                      <p className="truncate font-medium">{e.title}</p>
                      <p className="text-muted-foreground">
                        {whenText(e.start, e.end, tz, e.allDay)} · {nameOf(e.calendarId)}
                        {e.recurring ? " · repeats" : ""}
                      </p>
                      {(e.location || e.guests.length > 0) && (
                        <p className="truncate text-muted-foreground">
                          {[e.location, e.guests.length ? `${e.guests.length} guest${e.guests.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}
                        </p>
                      )}
                    </div>
                    {e.canEdit ? (
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" className="min-h-11 md:min-h-9" aria-label={`Edit ${e.title}`} onClick={() => setEditing(e)}>
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="min-h-11 md:min-h-9"
                          aria-label={`Cancel ${e.title}`}
                          onClick={() => {
                            setSeries(false);
                            setNotify(false);
                            setCancelNote(null);
                            setCancelling(e);
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">View only</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      <CalendarEventDialog open={adding} onOpenChange={setAdding} />
      <CalendarEventDialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)} event={editing} />

      <AlertDialog open={!!cancelling} onOpenChange={(o) => !o && !busy && setCancelling(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this event?</AlertDialogTitle>
            <AlertDialogDescription>It is removed from Google Calendar. This cannot be undone from Silicon AI.</AlertDialogDescription>
          </AlertDialogHeader>
          {cancelling && (
            <div className="space-y-3 text-sm">
              <p className="rounded-lg bg-muted p-3">
                <span className="font-medium">{cancelling.title}</span>
                <br />
                {whenText(cancelling.start, cancelling.end, tz, cancelling.allDay)} · {nameOf(cancelling.calendarId)}
                {cancelling.guests.length > 0 && (
                  <>
                    <br />
                    Guests: {cancelling.guests.map((g) => g.email).join(", ")}
                  </>
                )}
              </p>
              {cancelling.seriesId && (
                <label className="flex min-h-11 items-start gap-2">
                  <Checkbox checked={series} onCheckedChange={(v) => setSeries(v === true)} className="mt-0.5" />
                  <span>Cancel every occurrence of this repeating event, not only this one.</span>
                </label>
              )}
              {cancelling.guests.some((g) => !g.self) && (
                <label className="flex min-h-11 items-start gap-2">
                  <Checkbox checked={notify} onCheckedChange={(v) => setNotify(v === true)} className="mt-0.5" />
                  <span>Have Google email the guests that it is cancelled. Left unticked, it disappears from their calendars without an email.</span>
                </label>
              )}
              {cancelNote && <p role="alert">{cancelNote}</p>}
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep event</AlertDialogCancel>
            <Button variant="destructive" className="min-h-11 md:min-h-9" disabled={busy} onClick={() => void doCancel()}>
              {busy ? "Cancelling…" : series ? "Cancel whole series" : "Cancel event"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
