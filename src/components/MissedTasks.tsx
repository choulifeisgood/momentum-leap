import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, History } from "lucide-react";
import { toast } from "sonner";
import { applyReschedule, previewReschedule, type ReschedulePreview } from "@/lib/coach.functions";
import { browserTz } from "@/lib/schedule";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Open tasks whose time or day has passed, with a preview-then-apply reschedule. */
export function MissedTasks() {
  const tz = browserTz();
  const qc = useQueryClient();
  const previewFn = useServerFn(previewReschedule);
  const applyFn = useServerFn(applyReschedule);
  const [open, setOpen] = useState(false);

  const preview = useQuery({
    queryKey: ["tasks", "missed", tz],
    queryFn: (): Promise<ReschedulePreview> => previewFn({ data: { tz } }),
    retry: 1,
  });

  const apply = useMutation({
    mutationFn: (items: Array<{ taskId: string; startIso: string }>) => applyFn({ data: { tz, items } }),
    onSuccess: (res) => {
      setOpen(false);
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "conversations" });
      if (res.skipped) toast.message(`Moved ${res.moved}. ${res.skipped} could not be moved because the slot was no longer free — try again.`);
      else toast.success(`Moved ${res.moved} task${res.moved === 1 ? "" : "s"}.`);
    },
    onError: () => toast.error("Could not reschedule. Nothing was changed."),
  });

  const items = preview.data?.items ?? [];
  if (items.length === 0) return null;
  const movable = items.flatMap((i) => (i.newStartIso ? [{ taskId: i.taskId, startIso: i.newStartIso }] : []));

  return (
    <div className="mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-medium">
          <History className="h-4 w-4 shrink-0 text-primary" />
          {items.length} missed task{items.length === 1 ? "" : "s"}
        </p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{items.map((i) => i.title).join(" · ")}</p>
      </div>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Reschedule
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Reschedule missed tasks</DialogTitle>
            <DialogDescription>
              Each task moves to the next free slot in your working hours.{" "}
              {!preview.data?.calendarConnected
                ? "Google Calendar isn't connected, so only blocks planned here were avoided."
                : preview.data.calendarUnchecked
                  ? "Google Calendar couldn't be read, so these times are not checked against it."
                  : "Your Google Calendar events were avoided."}{" "}
              Nothing changes until you apply.
            </DialogDescription>
          </DialogHeader>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {items.map((i) => (
              <li key={i.taskId} className="px-3 py-2.5">
                <p className="text-sm font-medium">{i.title}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span>{i.oldLabel}</span>
                  <ArrowRight className="h-3 w-3" />
                  {i.newLabel ? <span className="font-medium text-foreground">{i.newLabel}</span> : <span>no free slot this week</span>}
                  <span>· {i.minutes} min</span>
                </p>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={movable.length === 0 || apply.isPending} onClick={() => apply.mutate(movable)}>
              {apply.isPending ? "Moving…" : `Move ${movable.length} task${movable.length === 1 ? "" : "s"}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
