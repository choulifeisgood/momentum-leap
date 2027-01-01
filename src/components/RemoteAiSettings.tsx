import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { getAiStatus } from "@/lib/coach.functions";

/** The person's own choice to let the language model process their messages. Off until they turn it on. */
export function RemoteAiSettings() {
  const qc = useQueryClient();
  const statusFn = useServerFn(getAiStatus);
  const status = useQuery({ queryKey: ["ai-status"], queryFn: () => statusFn() });
  const choice = useQuery({
    queryKey: ["ai-opt-in"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("user_id,remote_ai_opt_in").maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const [adult, setAdult] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = async (optIn: boolean) => {
    if (!choice.data || saving) return;
    setSaving(true);
    setNote(null);
    if (optIn) {
      if (!adult) {
        setSaving(false);
        return;
      }
      const confirmed = await supabase.auth.updateUser({ data: { silicon_adult_ai_v1: true } }).catch(() => null);
      if (!confirmed || confirmed.error) {
        setNote("Could not confirm eligibility. Try again.");
        setSaving(false);
        return;
      }
    }
    const { error } = await supabase
      .from("profiles")
      .update({ remote_ai_opt_in: optIn })
      .eq("user_id", choice.data.user_id);
    if (error) setNote("That didn't save. Nothing changed.");
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["ai-opt-in"] }),
      qc.invalidateQueries({ queryKey: ["ai-status"] }),
      qc.invalidateQueries({ queryKey: ["coach-home"] }),
      qc.invalidateQueries({ queryKey: ["studio-model-status"] }),
    ]);
    setSaving(false);
  };

  return (
    <section className="rounded-xl border border-border p-4" aria-labelledby="remote-ai-title">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h2 id="remote-ai-title" className="min-w-0 text-sm font-medium">
          Use Gemini 3.5 Flash-Lite for replies
        </h2>
        <Switch
          aria-labelledby="remote-ai-title"
          checked={!!choice.data?.remote_ai_opt_in}
          disabled={
            !choice.data ||
            saving ||
            (!choice.data.remote_ai_opt_in && (!adult || status.data?.state !== "opt_in_needed"))
          }
          onCheckedChange={(v) => void set(v)}
        />
      </div>
      {!choice.data?.remote_ai_opt_in && (
        <label className="mt-3 flex items-start gap-2 text-sm">
          <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} />I am 18 or older and
          want to use Gemini for my professional work. Turning on replies records this confirmation on my account.
        </label>
      )}
      {choice.data?.remote_ai_opt_in && status.data?.state === "opt_in_needed" && (
        <p className="mt-2 text-sm">Turn the switch off, confirm eligibility, then turn it back on.</p>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        When on, your message and the planning context for it are sent to Google's Gemini service to write the reply.
        When off, replies are built on this app's own rules and nothing is sent.
      </p>
      <p className="mt-2 text-sm" role="status">
        {status.isError || choice.isError
          ? "The language model setting couldn't be loaded."
          : status.data
            ? status.data.available
              ? "In use for your account."
              : status.data.reason
            : "Checking…"}
      </p>
      {note ? <p className="mt-1 text-sm text-destructive">{note}</p> : null}
    </section>
  );
}
