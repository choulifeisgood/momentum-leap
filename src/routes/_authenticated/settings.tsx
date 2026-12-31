import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { PageContainer, PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { LogOut, Download, Trash2 } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { exportUserData, deleteAccount } from "@/lib/account.functions";


import { NudgeSettings } from "@/components/NudgeSettings";
import { RemoteAiSettings } from "@/components/RemoteAiSettings";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [
    { title: "Settings — Silicon AI" },
    { name: "description", content: "Profile, working preferences, and account for Silicon AI." },
    { property: "og:title", content: "Settings — Silicon AI" },
    { property: "og:description", content: "Configure how Silicon AI works for you." },
  ] }),
  component: SettingsPage,
});

const ROLES = ["Founder / CEO", "Executive", "Manager", "Individual Contributor", "Investor", "Other"];

function SettingsPage() {
  const { user, signOut } = useAuth();
  const userId = user!.id;
  const qc = useQueryClient();

  const [form, setForm] = useState({
    display_name: "",
    role: "",
    profession: "",
    top_objectives: "",
    tone: "direct",
  });

  const profile = useQuery({
    queryKey: ["profile", userId],
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("*").eq("user_id", userId).maybeSingle();
      return data;
    },
  });

  useEffect(() => {
    if (profile.data) setForm({
      display_name: profile.data.display_name ?? "",
      role: profile.data.role ?? "",
      profession: profile.data.profession ?? "",
      top_objectives: profile.data.top_objectives ?? "",
      tone: profile.data.tone ?? "direct",
    });
  }, [profile.data]);

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("profiles").update({
        ...form,
        updated_at: new Date().toISOString(),
      }).eq("user_id", userId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["profile"] });
      toast.success("Profile updated.");
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <PageContainer>
      <PageHeader title="Settings" description="Profile, working preferences, and account." />

      <Card><CardContent className="space-y-4 p-6">
        <div><Label>Display name</Label><Input value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} /></div>
        <div><Label>Email</Label><Input value={user?.email ?? ""} disabled /></div>
        <div><Label>Role</Label>
          <Select value={form.role || undefined} onValueChange={(v) => setForm({ ...form, role: v })}>
            <SelectTrigger><SelectValue placeholder="Select your role" /></SelectTrigger>
            <SelectContent>{ROLES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div><Label>Profession / industry</Label><Input value={form.profession} onChange={(e) => setForm({ ...form, profession: e.target.value })} placeholder="e.g., SaaS founder, VC associate" /></div>
        <div><Label>Top objectives (this quarter)</Label>
          <Textarea rows={3} value={form.top_objectives} onChange={(e) => setForm({ ...form, top_objectives: e.target.value })} placeholder="What has to be true by end of quarter." />
        </div>
        <div><Label>Tone</Label>
          <Select value={form.tone} onValueChange={(v) => setForm({ ...form, tone: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="direct">Direct</SelectItem>
              <SelectItem value="supportive">Supportive</SelectItem>
              <SelectItem value="analytical">Analytical</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button onClick={() => save.mutate()} disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      </CardContent></Card>

      <NudgeSettings />
      <RemoteAiSettings />

      <Card className="mt-6"><CardContent className="space-y-3 p-6">
        <h3 className="font-semibold">Data & privacy</h3>
        <p className="text-sm text-muted-foreground">
          Your chats are saved to your account automatically, exactly as written. Goals, tasks and time blocks are saved only when you approve them. Everything is private to your account: other users cannot see it.{" "}
          <Link to="/privacy" className="font-medium text-primary underline-offset-2 hover:underline">How your data is handled</Link>
        </p>
        <p className="rounded-md border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
          Silicon AI is a planning tool. It is not financial, legal or medical advice.
        </p>
      </CardContent></Card>

      <Card className="mt-6"><CardContent className="space-y-3 p-6">
        <h3 className="font-semibold">Your data</h3>
        <div className="flex flex-wrap gap-2">
          <ExportButton />
          <DeleteAccountButton />
        </div>
        <p className="text-xs text-muted-foreground">Export downloads a file with everything saved in your account: every message exactly as written, earlier replies, goals, tasks, check-ins, Playbook and settings, plus which outside accounts are linked (never their access keys). Deleting your account ends access to linked accounts, removes all your data and then your sign-in. It cannot be undone; if a step fails you are told and can press delete again to finish.</p>
      </CardContent></Card>

      <Card className="mt-6"><CardContent className="p-6">
        <Button variant="outline" onClick={() => signOut()}>
          <LogOut className="mr-2 h-4 w-4" /> Sign out
        </Button>
      </CardContent></Card>
    </PageContainer>
  );
}

function ExportButton() {
  const run = useServerFn(exportUserData);
  const [busy, setBusy] = useState(false);
  return (
    <Button variant="outline" disabled={busy} onClick={async () => {
      setBusy(true);
      try {
        const data = await run({});
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `silicon-ai-export-${new Date().toISOString().slice(0,10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success("Export downloaded to this device.");
      } catch (e) {
        toast.error(e instanceof Error && e.message ? e.message : "Export failed. Nothing was downloaded.");
      } finally {
        setBusy(false);
      }
    }}>
      <Download className="mr-2 h-4 w-4" /> {busy ? "Preparing…" : "Export my data"}
    </Button>
  );
}

function DeleteAccountButton() {
  const run = useServerFn(deleteAccount);
  const [busy, setBusy] = useState(false);
  return (
    <Button variant="destructive" disabled={busy} onClick={async () => {
      if (!window.confirm("Permanently delete your account and all data? This cannot be undone.")) return;
      const check = window.prompt('Type "delete" to confirm.');
      if (check?.toLowerCase() !== "delete") return;
      setBusy(true);
      try {
        await run({});
        toast.success("Account deleted.");
        window.location.href = "/";
      } catch (e) {
        toast.error(e instanceof Error && e.message ? e.message : "Deletion did not finish. Press delete again.", { duration: 12000 });
        setBusy(false);
      }
    }}>
      <Trash2 className="mr-2 h-4 w-4" /> {busy ? "Deleting…" : "Delete account"}
    </Button>
  );
}

