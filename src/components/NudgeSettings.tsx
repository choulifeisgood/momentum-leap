import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function NudgeSettings() {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const qc = useQueryClient();
  const [form, setForm] = useState({ enabled: false, start: "21:00", end: "08:00" });

  const prefs = useQuery({
    queryKey: ["nudge-prefs", userId, "settings"],
    enabled: !!userId,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("nudges_enabled,quiet_hours_start,quiet_hours_end").eq("user_id", userId).maybeSingle();
      return data;
    },
  });

  useEffect(() => {
    if (prefs.data) setForm({ enabled: prefs.data.nudges_enabled, start: prefs.data.quiet_hours_start, end: prefs.data.quiet_hours_end });
  }, [prefs.data]);

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("profiles")
        .update({ nudges_enabled: form.enabled, quiet_hours_start: form.start || "21:00", quiet_hours_end: form.end || "08:00", nudge_snoozed_until: null, nudge_dismissed_on: null })
        .eq("user_id", userId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["nudge-prefs"] });
      toast.success("Nudge settings saved.");
    },
    onError: () => toast.error("Could not save nudge settings."),
  });

  return (
    <Card className="mt-6">
      <CardContent className="space-y-4 p-6">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
          <div>
            <h3 className="font-semibold">Nudges</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Off unless you turn it on. While the app is open, a small banner appears when a planned block is about to start or was missed, with one technique from your Playbook. No emails or push notifications are sent.
            </p>
          </div>
          <Switch checked={form.enabled} onCheckedChange={(v) => setForm({ ...form, enabled: v })} aria-label="Turn nudges on" />
        </div>
        <div className="grid max-w-sm grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="quiet-start">Quiet hours from</Label>
            <Input id="quiet-start" type="time" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quiet-end">Until</Label>
            <Input id="quiet-end" type="time" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} />
          </div>
        </div>
        <Button variant="outline" onClick={() => save.mutate()} disabled={save.isPending || prefs.isPending}>
          {save.isPending ? "Saving…" : "Save nudge settings"}
        </Button>
      </CardContent>
    </Card>
  );
}
