import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getBridgeStatus, runBridgeSmokeTest, setBridgePaused } from "@/lib/bridge.functions";
import { BRIDGE_NEVER, BRIDGE_TOOLS, MCP_URL } from "@/lib/bridge";
import { browserTz } from "@/lib/schedule";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

type Grant = { client: { id: string; name?: string | null }; scopes: string[]; granted_at: string };
type Step = { label: string; ok: boolean; detail: string };

/** Connected assistants: what they can read, who is connected, pause, disconnect, and a read-only self-check. */
export function AssistantBridgePanel() {
  const qc = useQueryClient();
  const statusFn = useServerFn(getBridgeStatus);
  const pauseFn = useServerFn(setBridgePaused);
  const testFn = useServerFn(runBridgeSmokeTest);
  const status = useQuery({ queryKey: ["bridge-status"], queryFn: () => statusFn() });
  const grants = useQuery({
    queryKey: ["bridge-grants"],
    enabled: status.data?.active === true,
    retry: false,
    queryFn: async (): Promise<Grant[]> => {
      const { data, error } = await supabase.auth.oauth.listGrants();
      if (error) throw error;
      return (data ?? []) as Grant[];
    },
  });
  const [revoke, setRevoke] = useState<Grant | null>(null);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [testing, setTesting] = useState(false);

  if (status.isPending) return <p>Checking…</p>;
  if (!status.data?.active)
    return <p>Assistant sign-in is not switched on for this site right now, so no outside assistant can sign in and nothing from your account is reachable.</p>;
  const paused = status.data.paused;

  const setPaused = async (next: boolean) => {
    qc.setQueryData(["bridge-status"], { active: true, paused: next });
    try {
      await pauseFn({ data: { paused: next } });
      toast.success(next ? "Assistants paused" : "Assistants resumed");
    } catch {
      qc.setQueryData(["bridge-status"], { active: true, paused: !next });
      toast.error("That change wasn't saved. Try again.");
    }
  };
  const disconnect = async (g: Grant) => {
    const { error } = await supabase.auth.oauth.revokeGrant({ clientId: g.client.id });
    if (error) {
      toast.error("That assistant wasn't disconnected. Try again.");
      return;
    }
    await qc.invalidateQueries({ queryKey: ["bridge-grants"] });
    toast.success(`${g.client.name || "The assistant"} was disconnected`);
  };
  const test = async () => {
    setTesting(true);
    setSteps(null);
    try {
      const server = (await testFn({ data: { tz: browserTz() } })).steps;
      // Asked from this browser without any sign-in, exactly as a stranger would.
      const unsigned: Step = await fetch("/mcp", { method: "POST", credentials: "omit", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })
        .then((r) => ({ label: "A caller without sign-in", ok: r.status === 401, detail: r.status === 401 ? "Refused, as it should be" : `Unexpected reply (${r.status})` }))
        .catch(() => ({ label: "A caller without sign-in", ok: false, detail: "Couldn't be checked" }));
      setSteps([...server, unsigned]);
    } catch {
      toast.error("The check didn't finish. Nothing was changed.");
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-4">
      <p>
        Each assistant signs in as you, asks for your approval on a Silicon AI page, and gets its own access that you can end here. There is no shared account and no assistant is approved in advance.
      </p>
      <div>
        <p className="font-medium text-foreground">What an approved assistant can do</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          {BRIDGE_TOOLS.map((t) => (
            <li key={t.name}>
              <span className="text-foreground">{t.title}</span> (<code className="text-xs">{t.name}</code>): {t.reads}
            </li>
          ))}
        </ul>
        <p className="mt-2">{BRIDGE_NEVER}</p>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
        <label htmlFor="bridge-paused" className="min-w-0">
          <span className="block font-medium text-foreground">Allow approved assistants to read</span>
          <span className="block">{paused ? "Paused: every assistant is refused until you switch this back on. Approvals are kept." : "On for the assistants you approved. Switch off to refuse them all at once without removing approvals."}</span>
        </label>
        <span className="grid min-h-11 place-items-center">
          <Switch id="bridge-paused" aria-label="Allow approved assistants to read" checked={!paused} onCheckedChange={(v) => void setPaused(!v)} />
        </span>
      </div>

      <div>
        <p className="font-medium text-foreground">Approved assistants</p>
        {grants.isPending ? (
          <p>Loading…</p>
        ) : grants.isError ? (
          <p>
            The list couldn't be loaded.{" "}
            <button type="button" className="min-h-11 font-medium text-primary md:min-h-0" onClick={() => void grants.refetch()}>
              Try again
            </button>
          </p>
        ) : !grants.data.length ? (
          <p>None yet. An assistant appears here after you approve it.</p>
        ) : (
          <ul className="mt-1 divide-y divide-border border-y border-border">
            {grants.data.map((g) => (
              <li key={g.client.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-foreground">{g.client.name || "Unnamed assistant"}</span>
                  <span className="block text-xs">Approved {new Date(g.granted_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</span>
                </span>
                <Button variant="outline" size="sm" className="min-h-11 md:min-h-9" onClick={() => setRevoke(g)}>
                  Disconnect
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <p className="font-medium text-foreground">Connect ChatGPT or Claude</p>
        <ol className="mt-1 list-decimal space-y-1 pl-5">
          <li>In the assistant, open its connector settings and add a custom connector (a remote MCP server). Whether this is offered depends on your plan with that assistant.</li>
          <li>
            Paste this address:{" "}
            <span className="inline-flex flex-wrap items-center gap-2">
              <code className="break-all rounded bg-muted px-2 py-1 text-xs text-foreground">{MCP_URL}</code>
              <button type="button" className="min-h-11 font-medium text-primary md:min-h-0" onClick={() => void navigator.clipboard.writeText(MCP_URL).then(() => toast.success("Address copied"))}>
                Copy
              </button>
            </span>
          </li>
          <li>Choose sign-in (OAuth) if asked. The assistant sends you to Silicon AI, where you sign in and press Allow or Deny.</li>
          <li>To try it, ask the assistant: "Use Silicon AI to list my goals."</li>
        </ol>
        <p className="mt-2">
          More help is on the <Link to="/support" className="font-medium text-primary">Support page</Link>.
        </p>
      </div>

      <div>
        <Button variant="outline" disabled={testing} onClick={() => void test()}>
          {testing ? "Checking…" : "Run a read-only check"}
        </Button>
        <p className="mt-1 text-xs">Runs the same lookups as you, shows counts only, and confirms a caller without sign-in is refused. It changes nothing and contacts no assistant.</p>
        {steps ? (
          <ul className="mt-2 space-y-1" aria-live="polite">
            {steps.map((s) => (
              <li key={s.label}>
                <span className={s.ok ? "text-foreground" : "text-destructive"}>{s.ok ? "Passed" : "Failed"}</span> · {s.label}: {s.detail}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <AlertDialog open={!!revoke} onOpenChange={(o) => !o && setRevoke(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {revoke?.client.name || "this assistant"}?</AlertDialogTitle>
            <AlertDialogDescription>Its access ends now. To use it again it must ask for your approval again. Nothing in your Silicon AI account is deleted.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep connected</AlertDialogCancel>
            <AlertDialogAction onClick={() => revoke && void disconnect(revoke)}>Disconnect</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
