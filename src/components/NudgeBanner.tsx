import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { browserTz, inQuietHours, localDate, localTime } from "@/lib/schedule";
import { rankStarters, STARTER_TECHNIQUES } from "@/lib/playbook";

/**
 * Opt-in, in-app only. Shows one Playbook technique when a planned block is
 * about to start or has just been missed. Respects quiet hours, snooze and dismiss.
 */
export function NudgeBanner() {
  const { user } = useAuth();
  const userId = user?.id;
  const qc = useQueryClient();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const prefs = useQuery({
    queryKey: ["nudge-prefs", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("nudges_enabled,quiet_hours_start,quiet_hours_end,nudge_snoozed_until,nudge_dismissed_on")
        .eq("user_id", userId ?? "")
        .maybeSingle();
      return data;
    },
  });

  const tz = browserTz();
  const today = localDate(now, tz);
  const p = prefs.data;
  const allowed =
    !!p?.nudges_enabled &&
    !inQuietHours(localTime(now, tz), p.quiet_hours_start, p.quiet_hours_end) &&
    !(p.nudge_snoozed_until && Date.parse(p.nudge_snoozed_until) > now) &&
    p.nudge_dismissed_on !== today;

  const target = useQuery({
    queryKey: ["nudge-target", userId, Math.floor(now / 300_000)],
    enabled: !!userId && allowed,
    queryFn: async () => {
      const from = new Date(now - 3 * 3_600_000).toISOString();
      const to = new Date(now + 10 * 60_000).toISOString();
      const { data: tasks } = await supabase
        .from("tasks")
        .select("id,title,scheduled_start,scheduled_end")
        .is("deleted_at", null)
        .in("status", ["pending", "in_progress"])
        .gte("scheduled_start", from)
        .lte("scheduled_start", to)
        .order("scheduled_start", { ascending: false })
        .limit(1);
      const task = tasks?.[0];
      if (!task?.scheduled_start) return null;
      const { data: notes } = await supabase.rpc("match_playbook", { q: task.title, max_results: 1 });
      const own = notes?.[0];
      const starter = rankStarters(`${task.title} start`, 1)[0] ?? STARTER_TECHNIQUES[1];
      const tip = own
        ? { title: own.title, text: own.content, starter: false }
        : starter
          ? { title: starter.title, text: starter.content, starter: true }
          : null;
      return { task, tip };
    },
  });

  const update = useMutation({
    mutationFn: async (patch: { nudge_snoozed_until?: string; nudge_dismissed_on?: string }) => {
      const { error } = await supabase.from("profiles").update(patch).eq("user_id", userId ?? "");
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["nudge-prefs"] }),
  });

  if (!allowed || !target.data) return null;
  const { task, tip } = target.data;
  const start = Date.parse(task.scheduled_start ?? "");
  const mins = Math.round((start - now) / 60_000);
  const when = mins > 0 ? `starts in ${mins} min` : mins > -5 ? "starts now" : `was due at ${localTime(start, tz)}`;
  const first = tip ? (tip.text.split(/(?<=[.!?])\s/)[0] ?? "").slice(0, 180) : "";

  return (
    <div role="status" className="flex shrink-0 items-start gap-3 border-b border-border bg-primary-soft px-4 py-2.5 text-sm">
      <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          “{task.title}” {when}
        </p>
        {tip && (
          <p className="mt-0.5 text-muted-foreground">
            <Link to="/playbook" className="font-medium text-foreground underline underline-offset-2">
              {tip.title}
            </Link>
            {tip.starter ? " (starter technique)" : " (your Playbook)"}: {first}
          </p>
        )}
        <div className="mt-1.5 flex flex-wrap gap-3 text-xs font-medium">
          <Link to="/tasks" className="text-primary">
            Open Today
          </Link>
          <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => update.mutate({ nudge_snoozed_until: new Date(Date.now() + 30 * 60_000).toISOString() })}>
            Snooze 30 min
          </button>
        </div>
      </div>
      <button type="button" aria-label="Dismiss nudges for today" title="Dismiss for today" className="rounded p-1 text-muted-foreground hover:text-foreground" onClick={() => update.mutate({ nudge_dismissed_on: today })}>
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
