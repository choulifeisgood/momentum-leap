import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { BRIDGE_NEVER, BRIDGE_TOOLS } from "@/lib/bridge";

type Details = { client?: { name?: string } | null; redirect_url?: string; redirect_to?: string } | null;
type Result = { data: Details; error: { message: string } | null };
// The sign-in library's assistant-access methods are newer than its bundled types.
const oauth = (supabase.auth as unknown as {
  oauth: {
    getAuthorizationDetails(id: string): Promise<Result>;
    approveAuthorization(id: string): Promise<Result>;
    denyAuthorization(id: string): Promise<Result>;
  };
}).oauth;

export const Route = createFileRoute("/.lovable/oauth/consent")({
  // SSR has no browser session and would redirect signed-in users.
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({
    authorization_id: typeof s["authorization_id"] === "string" ? s["authorization_id"] : "",
  }),
  head: () => ({
    meta: [
      { title: "Allow an assistant — Silicon AI" },
      { name: "description", content: "Review which assistant is asking for read-only access to your Silicon AI goals, tasks and schedule." },
      { name: "robots", content: "noindex" },
    ],
  }),
  beforeLoad: async ({ search, location }) => {
    if (!search.authorization_id) throw new Error("This link is missing its request. Start again from your assistant.");
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/auth", search: { mode: "login", next: location.pathname + location.searchStr } });
  },
  loader: async ({ location }) => {
    const id = new URLSearchParams(location.searchStr).get("authorization_id") ?? "";
    const { data, error } = await oauth.getAuthorizationDetails(id);
    if (error) throw new Error("This request has expired or was already answered. Start again from your assistant.");
    const immediate = data?.redirect_url ?? data?.redirect_to;
    if (immediate && !data?.client) throw redirect({ href: immediate });
    return data;
  },
  component: Consent,
  errorComponent: ({ error }) => (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-3 p-6">
      <Logo />
      <h1 className="text-xl font-semibold">This request can&apos;t be shown</h1>
      <p className="text-sm text-muted-foreground">{error instanceof Error ? error.message : "Start again from your assistant."}</p>
    </main>
  ),
});

function Consent() {
  const details = Route.useLoaderData();
  const { authorization_id } = Route.useSearch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = details?.client?.name ?? "An assistant";
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? null));
  }, []);

  async function decide(approve: boolean) {
    setBusy(true);
    setError(null);
    const { data, error } = approve ? await oauth.approveAuthorization(authorization_id) : await oauth.denyAuthorization(authorization_id);
    const target = data?.redirect_url ?? data?.redirect_to;
    if (error || !target) {
      setBusy(false);
      setError("That didn't go through. Nothing was shared. Try again, or start over from your assistant.");
      return;
    }
    window.location.href = target;
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
      <Logo />
      <h1 className="text-xl font-semibold">Let {name} read your Silicon AI?</h1>
      <p className="text-sm text-muted-foreground">{name} will act as you, with read-only access. If you allow it, it can:</p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        {BRIDGE_TOOLS.map((t) => (
          <li key={t.name}>
            <span className="text-foreground">{t.title}:</span> {t.reads}
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">{BRIDGE_NEVER}</p>
      <p className="text-sm text-muted-foreground">
        Signed in as <span className="text-foreground">{email ?? "your account"}</span>. You can pause or disconnect this assistant at any time in Silicon AI under Connections.
      </p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void decide(true)} className="min-h-11">Allow read-only access</Button>
        <Button disabled={busy} variant="outline" onClick={() => void decide(false)} className="min-h-11">Deny</Button>
      </div>
    </main>
  );
}
