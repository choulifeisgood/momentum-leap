import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { PageContainer, PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { softDeleteWithUndo } from "@/lib/undo";
import { trackingPatch } from "@/lib/taskTracking";
import { MissedTasks } from "@/components/MissedTasks";

import { format } from "date-fns";

export const Route = createFileRoute("/_authenticated/tasks")({
  validateSearch: (s: Record<string, unknown>): { day?: string } => typeof s["day"] === "string" ? { day: s["day"] } : {},
  head: () => ({ meta: [
    { title: "Schedule — Silicon AI" },
    { name: "description", content: "Your day's execution plan: focused blocks tied to strategic outcomes." },
    { property: "og:title", content: "Schedule — Silicon AI" },
    { property: "og:description", content: "Plan today around your highest-leverage outcomes." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: TasksPage,
});

const ENERGY = ["low", "medium", "high"] as const;
const TYPES = ["deep", "shallow", "admin", "decision", "research", "waiting"] as const;
const STATUSES = ["pending", "in_progress", "done", "deferred"] as const;

function TasksPage() {
  const { user } = useAuth();
  const userId = user!.id;
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const { day } = Route.useSearch();
  const navigate = useNavigate();
  const today = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : format(new Date(), "yyyy-MM-dd");

  const tasks = useQuery({
    queryKey: ["tasks", userId, today],
    queryFn: async () => {
      const { data } = await supabase
        .from("tasks")
        .select("*")
        .eq("user_id", userId)
        .eq("task_date", today)
        .is("deleted_at", null)
        .order("scheduled_start", { nullsFirst: false })
        .order("created_at");
      return data ?? [];
    },
  });

  const outcomes = useQuery({
    queryKey: ["all-outcomes", userId],
    queryFn: async () => {
      const { data } = await supabase.from("outcomes").select("id, title").eq("user_id", userId).is("deleted_at", null).eq("status", "active");
      return data ?? [];
    },
  });

  const create = useMutation({
    mutationFn: async ({ task, intention }: any) => {
      const { data, error } = await supabase
        .from("tasks")
        .insert({ ...task, user_id: userId, task_date: today })
        .select()
        .single();
      if (error) throw error;
      if (intention?.if_context && intention?.then_action) {
        await supabase.from("intentions").insert({
          user_id: userId,
          task_id: data.id,
          if_context: intention.if_context,
          then_action: intention.then_action,
          obstacle: intention.obstacle || null,
          backup_plan: intention.backup_plan || null,
        });
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dash-tasks"] });
      setOpen(false);
      toast.success("Task saved.");
    },
    onError: (e: any) => toast.error(e.message),
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const task = tasks.data?.find((t) => t.id === id);
      const tracking = trackingPatch(task ?? { started_at: null, actual_minutes: null }, status === "done" ? "finish" : "pause", Date.now());
      const { error } = await supabase.from("tasks").update({ ...tracking, status, completed_at: status === "done" ? new Date().toISOString() : null }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["coach-home"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  // Start, pause and finish: time spent is added up only while a task is running.
  const track = useMutation({
    mutationFn: async ({ task, action }: { task: any; action: "start" | "pause" | "finish" }) => {
      const patch = trackingPatch(task, action, Date.now());
      const { error } = await supabase.from("tasks").update(patch).eq("id", task.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["coach-home"] });
    },
    onError: () => toast.error("Could not update the task. Nothing changed."),
  });

  const doDelete = (id: string) => {
    softDeleteWithUndo({
      table: "tasks",
      id,
      label: "Task",
      onChange: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
    });
  };


  return (
    <PageContainer>
      <PageHeader
        title="Schedule"
        description={format(new Date(`${today}T12:00:00`), "EEEE, MMM d")}
        action={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="mr-1 h-4 w-4" /> New task</Button></DialogTrigger>
            <TaskDialog
              outcomes={outcomes.data ?? []}
              saving={create.isPending}
              onSave={(t, i) => create.mutate({ task: t, intention: i })}
            />
          </Dialog>
        }
      />

      <div className="mb-4 flex items-center gap-2">
        <Label htmlFor="schedule-day">Day</Label>
        <Input id="schedule-day" type="date" value={today} className="w-auto" onChange={(e) => navigate({ to: "/tasks", search: { day: e.target.value || format(new Date(), "yyyy-MM-dd") } })} />
      </div>
      <MissedTasks />

      {tasks.isPending ? (
        <Card><CardContent className="p-12 text-center text-sm text-muted-foreground">Loading…</CardContent></Card>
      ) : tasks.data && tasks.data.length > 0 ? (
        <div className="space-y-2">
          {tasks.data.map((t: any) => (
            <Card key={t.id}>
              <CardContent className="flex flex-wrap items-center gap-3 p-4 sm:gap-4">
                <Checkbox
                  checked={t.status === "done"}
                  onCheckedChange={(v) => setStatus.mutate({ id: t.id, status: v ? "done" : "pending" })}
                />
                <div className="min-w-0 flex-1">
                  <div className={`font-medium ${t.status === "done" ? "line-through text-muted-foreground" : ""}`}>{t.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {t.task_type} · {t.estimated_minutes} min · {t.energy_required} energy
                    {t.scheduled_start
                      ? ` · ${format(new Date(t.scheduled_start), "HH:mm")}${t.scheduled_end ? `–${format(new Date(t.scheduled_end), "HH:mm")}` : ""}`
                      : t.planned_time && ` · ${t.planned_time}`}
                    {t.reschedule_count > 0 && ` · rescheduled ${t.reschedule_count}×`}
                    {t.started_at ? " · running" : t.status === "in_progress" ? " · paused" : ""}
                    {t.actual_minutes ? ` · ${t.actual_minutes} min spent` : ""}
                  </div>
                </div>
                {t.status !== "done" && (
                  <div className="flex items-center gap-1.5">
                    {t.started_at ? (
                      <Button variant="outline" size="sm" className="h-11 md:h-8" disabled={track.isPending} onClick={() => track.mutate({ task: t, action: "pause" })}>
                        Pause
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" className="h-11 md:h-8" disabled={track.isPending} onClick={() => track.mutate({ task: t, action: "start" })}>
                        {t.status === "in_progress" ? "Resume" : "Start"}
                      </Button>
                    )}
                    <Button size="sm" className="h-11 md:h-8" disabled={track.isPending} onClick={() => track.mutate({ task: t, action: "finish" })}>
                      Finish
                    </Button>
                  </div>
                )}
                <Select value={t.status} onValueChange={(v) => setStatus.mutate({ id: t.id, status: v })}>
                  <SelectTrigger className="h-8 w-[140px] text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
                <Button variant="ghost" size="icon" onClick={() => doDelete(t.id)}>
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>

              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card><CardContent className="p-12 text-center text-muted-foreground">
          No tasks for this day. Add one to start executing.
        </CardContent></Card>
      )}
    </PageContainer>
  );
}

function TaskDialog({ outcomes, onSave, saving }: { outcomes: any[]; saving: boolean; onSave: (t: any, i: any) => void }) {
  const [task, setTask] = useState<any>({
    title: "", outcome_id: null, estimated_minutes: 60,
    energy_required: "medium", task_type: "deep", planned_time: "", status: "pending",
  });
  const [intent, setIntent] = useState({
    if_context: "", then_action: "", obstacle: "", backup_plan: "",
  });
  return (
    <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
      <DialogHeader><DialogTitle>New task</DialogTitle></DialogHeader>
      <div className="space-y-3">
        <div><Label>Title</Label><Input value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} placeholder="e.g., Draft Q3 board deck outline" /></div>
        <div><Label>Related outcome (optional)</Label>
          <Select value={task.outcome_id ?? "none"} onValueChange={(v) => setTask({ ...task, outcome_id: v === "none" ? null : v })}>
            <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              {outcomes.map((g) => <SelectItem key={g.id} value={g.id}>{g.title}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div><Label>Minutes</Label><Input type="number" value={task.estimated_minutes} onChange={(e) => setTask({ ...task, estimated_minutes: Number(e.target.value) })} /></div>
          <div><Label>Energy</Label>
            <Select value={task.energy_required} onValueChange={(v) => setTask({ ...task, energy_required: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{ENERGY.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Type</Label>
            <Select value={task.task_type} onValueChange={(v) => setTask({ ...task, task_type: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{TYPES.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div><Label>Planned time</Label><Input value={task.planned_time} onChange={(e) => setTask({ ...task, planned_time: e.target.value })} placeholder="e.g., 9:00–10:00" /></div>

        <div className="rounded-lg border border-dashed border-border bg-muted/30 p-3">
          <div className="mb-2 text-sm font-medium">Implementation intention (if-then)</div>
          <div className="space-y-2">
            <div><Label className="text-xs">If…</Label><Input value={intent.if_context} onChange={(e) => setIntent({ ...intent, if_context: e.target.value })} placeholder="it is 9:00 after my first coffee" /></div>
            <div><Label className="text-xs">Then I will…</Label><Input value={intent.then_action} onChange={(e) => setIntent({ ...intent, then_action: e.target.value })} placeholder="open the deck and outline 3 sections" /></div>
            <div><Label className="text-xs">Obstacle</Label><Input value={intent.obstacle} onChange={(e) => setIntent({ ...intent, obstacle: e.target.value })} placeholder="slack pings" /></div>
            <div><Label className="text-xs">Backup plan</Label><Input value={intent.backup_plan} onChange={(e) => setIntent({ ...intent, backup_plan: e.target.value })} placeholder="close slack, mute phone for 45 min" /></div>
          </div>
        </div>

        <Button className="w-full" disabled={!task.title || saving} onClick={() => onSave(task, intent)}>{saving ? "Saving…" : "Save task"}</Button>
      </div>
    </DialogContent>
  );
}
