import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BRAND } from "@/lib/brand";
import { Logo } from "@/components/Logo";
import { LINK_EXPIRED, MIN_PASSWORD, passwordProblem, recoveryLinkState, updateErrorMessage } from "@/lib/passwordRecovery";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: `Choose a new password — ${BRAND.name}` },
      { name: "description", content: "Set a new password for your Silicon AI account." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPassword,
});

type Stage = "checking" | "ready" | "expired" | "done";

function ResetPassword() {
  const [stage, setStage] = useState<Stage>("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const stageRef = useRef<Stage>("checking");
  const set = (s: Stage) => {
    stageRef.current = s;
    setStage(s);
  };

  useEffect(() => {
    // The auth client validates the link and reports a recovery session; this page never handles the token itself.
    const link = recoveryLinkState(window.location.hash, window.location.search);
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" && stageRef.current === "checking") set("ready");
    });
    if (link === "expired") set("expired");
    const timer = window.setTimeout(
      () => {
        if (stageRef.current === "checking") set("expired");
      },
      link === "pending" ? 10000 : 2500,
    );
    return () => {
      data.subscription.unsubscribe();
      window.clearTimeout(timer);
    };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const p = passwordProblem(password, confirm);
    setProblem(p);
    if (p) return;
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        const r = updateErrorMessage(error);
        if (r.expired) set("expired");
        else setProblem(r.message);
        return;
      }
      setPassword("");
      setConfirm("");
      set("done");
    } catch {
      setProblem("The password couldn't be changed just now. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5 py-10">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-8 inline-flex" aria-label="Silicon AI home">
          <Logo />
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          {stage === "done" ? "Password changed" : stage === "expired" ? "Link not valid" : "Choose a new password"}
        </h1>

        {stage === "checking" && (
          <p role="status" className="mt-3 text-sm text-muted-foreground">
            Checking your reset link…
          </p>
        )}

        {stage === "expired" && (
          <div role="alert" className="mt-3 space-y-5 text-sm text-muted-foreground">
            <p>{LINK_EXPIRED}</p>
            <div className="flex flex-col gap-2">
              <Link to="/auth" search={{ mode: "forgot" }} className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-4 font-medium text-primary-foreground">
                Request a new link
              </Link>
              <Link to="/auth" search={{ mode: "login" }} className="inline-flex h-11 items-center justify-center rounded-md border border-border px-4 font-medium text-foreground">
                Back to sign in
              </Link>
            </div>
          </div>
        )}

        {stage === "ready" && (
          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="new-password">New password</Label>
              <Input id="new-password" className="h-11" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby="pw-help" aria-invalid={!!problem} />
              <p id="pw-help" className="text-xs text-muted-foreground">
                At least {MIN_PASSWORD} characters.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm-password">Repeat new password</Label>
              <Input id="confirm-password" className="h-11" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={!!problem} />
            </div>
            <p role="alert" className="min-h-5 text-sm text-destructive">
              {problem}
            </p>
            <Button type="submit" className="h-11 w-full" disabled={saving}>
              {saving ? "Saving…" : "Save new password"}
            </Button>
          </form>
        )}

        {stage === "done" && (
          <div role="status" className="mt-3 space-y-5 text-sm text-muted-foreground">
            <p>Your password is changed and you are signed in on this device. Use the new password next time, including in the phone app.</p>
            <Link to="/coach" className="inline-flex h-11 w-full items-center justify-center rounded-md bg-primary px-4 font-medium text-primary-foreground">
              Continue to Silicon AI
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
