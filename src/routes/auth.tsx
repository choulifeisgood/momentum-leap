import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { BRAND } from "@/lib/brand";
import { Logo } from "@/components/Logo";
import { oauthReturnPath } from "@/lib/oauth-return-path";
import { requestPasswordReset } from "@/lib/passwordRecovery";

const searchSchema = z.object({
  mode: z.enum(["login", "signup", "forgot"]).optional().default("login"),
  next: z.string().optional(),
});

export const Route = createFileRoute("/auth")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: `Sign in — ${BRAND.name}` },
      { name: "description", content: "Sign in to Silicon AI to plan a day that fits your calendar." },
      { property: "og:title", content: `Sign in — ${BRAND.name}` },
      { property: "og:description", content: "Sign in to Silicon AI to plan a day that fits your calendar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { mode, next } = Route.useSearch();
  // Only an assistant-access request may send a person somewhere other than chat after sign-in.
  const safeNext = oauthReturnPath(next);
  const returnTo = safeNext.startsWith("/.lovable/oauth/consent?") ? safeNext : null;
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [isSignup, setIsSignup] = useState(mode === "signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [forgot, setForgot] = useState(mode === "forgot");
  const [resetNote, setResetNote] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    setIsSignup(mode === "signup");
    setForgot(mode === "forgot");
  }, [mode]);

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setResetNote(null);
    // The link in the email returns to this same site's password page.
    const result = await requestPasswordReset(supabase.auth, email, window.location.origin);
    setResetNote(result);
    setSubmitting(false);
  }

  useEffect(() => {
    if (loading || !user) return;
    if (returnTo) window.location.assign(returnTo);
    else navigate({ to: "/coach" });
  }, [user, loading, navigate, returnTo]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email || !password) {
      toast.error("Email and password are required.");
      return;
    }
    if (password.length < 6) {
      toast.error("Password must be at least 6 characters.");
      return;
    }
    setSubmitting(true);
    try {
      if (isSignup) {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: returnTo ? new URL(returnTo, window.location.origin).href : window.location.origin,
            data: { display_name: displayName || email.split("@")[0] },
          },
        });
        if (error) throw error;
        toast.success("Account created. Welcome!");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success("Welcome back.");
      }
      // Auth state listener will flip user; redirect happens in the effect above.
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogle() {
    const result = await lovable.auth.signInWithOAuth("google", { redirect_uri: returnTo ? new URL(returnTo, window.location.origin).href : window.location.origin });
    if (result.error) toast.error("Google sign-in failed");
  }

  return (
    <div className="grid min-h-screen bg-background md:grid-cols-2">
      <aside className="hidden flex-col justify-between border-r border-border bg-sidebar p-10 md:flex">
        <Link to="/" aria-label="Silicon AI home">
          <Logo />
        </Link>
        <div className="max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">Speak a goal. Get a day that fits your calendar. Recover when it changes.</h2>
          <ul className="mt-6 space-y-3 text-sm text-muted-foreground">
            <li>Your chats are saved privately to your account as you go.</li>
            <li>Suggested goals, tasks and time blocks are added to your schedule only after you approve them.</li>
            <li>Plans avoid your commitments, and your Google Calendar if you connect it, and are not placed in the past.</li>
            <li>The Gemini language model is optional, off until you turn it on, and may be unavailable.</li>
            <li>Your Playbook stays private to your account.</li>
          </ul>
        </div>
        <p className="text-xs text-muted-foreground">Private beta. A productivity tool, not medical advice.</p>
      </aside>

      <main className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm">
          <Link to="/" className="mb-8 inline-flex md:hidden" aria-label="Silicon AI home">
            <Logo />
          </Link>
          {forgot ? (
            <>
              <h1 className="text-2xl font-semibold tracking-tight">Reset your password</h1>
              <p className="mt-1 text-sm text-muted-foreground">Enter the email you signed up with. We'll send a link to choose a new password. If you signed up with Google, use Continue with Google instead.</p>
              <form onSubmit={handleForgot} className="mt-6 space-y-4" noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="reset-email">Email</Label>
                  <Input id="reset-email" className="h-11" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <p role="status" aria-live="polite" className={`min-h-5 text-sm ${resetNote && !resetNote.ok ? "text-destructive" : "text-foreground"}`}>
                  {resetNote?.message}
                </p>
                <Button type="submit" className="h-11 w-full" disabled={submitting}>
                  {submitting ? "Please wait…" : resetNote?.ok ? "Send again" : "Send reset link"}
                </Button>
              </form>
              <p className="mt-6 text-center text-sm text-muted-foreground">
                <button type="button" onClick={() => { setForgot(false); setIsSignup(false); setResetNote(null); }} className="inline-flex min-h-11 items-center font-medium text-primary hover:underline">
                  Back to sign in
                </button>
              </p>
            </>
          ) : (
            <>
          <h1 className="text-2xl font-semibold tracking-tight">{isSignup ? "Create your account" : "Welcome back"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isSignup ? "Start with one goal. It takes a minute." : "Sign in to pick up where you left off."}
          </p>

          <Button type="button" variant="outline" className="mt-6 h-11 w-full" onClick={handleGoogle}>
            Continue with Google
          </Button>

          <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" />
            or
            <div className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {isSignup && (
              <div className="space-y-1.5">
                <Label htmlFor="name">Name</Label>
                <Input id="name" className="h-11" autoComplete="name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Your name" />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" className="h-11" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" className="h-11" type="password" autoComplete={isSignup ? "new-password" : "current-password"} required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            {!isSignup && (
              <button type="button" onClick={() => { setForgot(true); setResetNote(null); }} className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">
                Forgot password?
              </button>
            )}
            <Button type="submit" className="h-11 w-full" disabled={submitting}>
              {submitting ? "Please wait…" : isSignup ? "Create account" : "Sign in"}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            {isSignup ? "Already have an account?" : "New here?"}{" "}
            <button type="button" onClick={() => setIsSignup(!isSignup)} className="font-medium text-primary hover:underline">
              {isSignup ? "Sign in" : "Create one"}
            </button>
          </p>
            </>
          )}
          <p className="mt-4 text-center text-xs text-muted-foreground">
            Chats are saved to your account automatically. See how your data is handled in{" "}
            <Link to="/privacy" className="font-medium text-foreground underline underline-offset-2">
              Privacy
            </Link>
            .
          </p>
        </div>
      </main>
    </div>
  );
}
