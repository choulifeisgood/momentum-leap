import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarPlus, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { pushTaskToGoogle } from "@/lib/coach.functions";
import { Button } from "@/components/ui/button";

/** Time blocks saved in Alpha Momentum, and whether each one is on Google Calendar. */
export function PlannedBlocks({ connected }: { connected: boolean }) {
  const qc = useQueryClient();
  const pushFn = useServerFn(pushTaskToGoogle);
  const [busyId, setBusyId] = useState<string | null>(null);

  const blocks = useQuery({
    queryKey: ["tasks", "planned-blocks"],
    queryFn: async () => {
      const from = new Date();
      from.setHours(0, 0, 0, 0);
      const { data, error } = await supabase
        .from("tasks")
        .select("id,title,status,scheduled_start,scheduled_end,google_event_id")
        .is("deleted_at", null)
        .gte("scheduled_start", from.toISOString())
        .order("scheduled_start")
        .order("id")
        .limit(60);
      if (error) throw error;
      return data ?? [];
    },
  });

  async function push(id: string) {
    setBusyId(id);
    try {
      const res = await pushFn({ data: { taskId: id } });
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["calendar-today"] });
    } catch {
      toast.error("Couldn't reach Google Calendar. Nothing was added.");
    } finally {
      setBusyId(null);
    }
  }

  const fmt = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="mt-8">
      <h3 className="mb-1 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Your planned blocks</h3>
      <p className="mb-3 text-xs text-muted-foreground">
        Saved in Alpha Momentum. A block only appears on Google Calendar after you add it there yourself.
      </p>
      {blocks.isPending ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : blocks.isError ? (
        <p className="text-sm text-muted-foreground">
          Couldn't load your blocks.{" "}
          <button type="button" className="font-medium text-primary" onClick={() => blocks.refetch()}>
            Retry
          </button>
        </p>
      ) : blocks.data.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          No time blocks yet. Ask the coach to plan your day, then save the cards you want.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {blocks.data.map((b) => (
            <li key={b.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className={`truncate text-sm font-medium ${b.status === "done" ? "text-muted-foreground line-through" : ""}`}>{b.title}</p>
                <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                  {b.scheduled_start && new Date(b.scheduled_start).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}{" "}
                  {b.scheduled_start && fmt(b.scheduled_start)}
                  {b.scheduled_end && `–${fmt(b.scheduled_end)}`}
                </p>
              </div>
              {b.google_event_id ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
                  <Check className="h-3.5 w-3.5" /> On Google Calendar
                </span>
              ) : connected ? (
                <Button size="sm" variant="outline" disabled={busyId === b.id} onClick={() => push(b.id)}>
                  {busyId === b.id ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <CalendarPlus className="mr-1.5 h-3.5 w-3.5" />}
                  Add to Google
                </Button>
              ) : (
                <span className="text-xs text-muted-foreground">Not on Google</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
