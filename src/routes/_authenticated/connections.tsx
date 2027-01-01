import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCalendarStatus } from "@/lib/calendar.functions";
import { getAiStatus } from "@/lib/coach.functions";
import { getGmailStatus } from "@/lib/gmail.functions";
import { getBridgeStatus } from "@/lib/bridge.functions";
import { toast } from "sonner";
import { GmailPanel, gmailStateLabel } from "@/components/GmailPanel";
import { GoogleDocsPanel, docsStateLabel } from "@/components/GoogleDocsPanel";
import { getDocsStatus } from "@/lib/gdocs.functions";
import { PageContainer, PageHeader } from "@/components/AppShell";
import { ContextPanel } from "@/components/context/ContextPanel";

export const Route = createFileRoute("/_authenticated/connections")({
  head: () => ({
    meta: [
      { title: "Connections — Silicon AI" },
      { name: "description", content: "See exactly which services Silicon AI is connected to, and which it is not." },
      { property: "og:title", content: "Connections — Silicon AI" },
      { property: "og:description", content: "See exactly which services Silicon AI is connected to, and which it is not." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ConnectionsPage,
});

function Item({ name, state, on, children }: { name: string; state: string; on: boolean; children: React.ReactNode }) {
  return (
    <li className="grid gap-1 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-6">
      <div className="min-w-0">
        <h3 className="text-base font-semibold">{name}</h3>
        <div className="mt-1 text-sm text-muted-foreground">{children}</div>
      </div>
      <p className="flex items-center gap-2 text-sm font-medium">
        <span className={on ? "h-2 w-2 rounded-full bg-success" : "h-2 w-2 rounded-full bg-muted-foreground/40"} />
        {state}
      </p>
    </li>
  );
}

function ConnectionsPage() {
  const calFn = useServerFn(getCalendarStatus);
  const aiFn = useServerFn(getAiStatus);
  const cal = useQuery({ queryKey: ["calendar-status"], queryFn: () => calFn() });
  const gmailFn = useServerFn(getGmailStatus);
  const gmail = useQuery({ queryKey: ["gmail-status"], queryFn: () => gmailFn() });
  const gdocsFn = useServerFn(getDocsStatus);
  const gdocs = useQuery({ queryKey: ["gdocs-status"], queryFn: () => gdocsFn() });
  const bridgeFn = useServerFn(getBridgeStatus);
  const bridge = useQuery({ queryKey: ["bridge-status"], queryFn: () => bridgeFn() });
  const mcpUrl = typeof window === "undefined" ? "/mcp" : new URL("/mcp", window.location.origin).toString();
  const ai = useQuery({ queryKey: ["ai-status"], queryFn: () => aiFn() });
  const pending = (q: { isPending: boolean; isError: boolean }) => (q.isPending ? "Checking…" : q.isError ? "Couldn't check" : null);

  return (
    <PageContainer>
      <PageHeader title="Connections" description="Your permissions, in one place: what Silicon AI may read for your brief, and which accounts are connected. Each status is checked live, not assumed." />
      <ContextPanel />
      <h2 className="mt-10 text-lg font-semibold">Connected accounts</h2>
      <p className="mt-1 text-sm text-muted-foreground">Connecting an account is separate from using it in your brief. Disconnecting here revokes Silicon AI's access to that account.</p>
      <ul className="mt-4 divide-y divide-border border-y border-border">
        <Item name="Google Calendar" on={cal.data?.connected === true} state={pending(cal) ?? (cal.data?.connected ? "Connected" : "Not connected")}>
          <p>Your own account. Silicon AI reads your calendars to plan around real busy time and to show your events. It adds, moves or cancels an event only when you review that exact change and confirm it, checks for clashes first, and emails guests only if you tick that.</p>
          <Link to="/calendar" className="mt-1 inline-flex min-h-11 items-center font-medium text-primary md:min-h-0">
            {cal.data?.connected ? "View events, add, move or cancel" : "Connect in Calendar"}
          </Link>
        </Item>
        <Item name="Calendar file and mail draft" on state="Always available">
          <p>Plan day can hand you a calendar file and an editable mail draft without connecting anything. You send or import them yourself. Tasks you keep only in Silicon AI stay private and are not put on Google unless you ask.</p>
        </Item>
        <Item name="Gmail" on={gmail.data?.connected === true} state={pending(gmail) ?? gmailStateLabel(gmail.data)}>
          <GmailPanel />
        </Item>
        <Item name="Google Docs" on={gdocs.data?.drive.connected === true && gdocs.data.docs.connected === true} state={pending(gdocs) ?? docsStateLabel(gdocs.data)}>
          <GoogleDocsPanel />
        </Item>
        <Item name="Language model" on={ai.data?.available === true} state={pending(ai) ?? (ai.data?.available ? "Connected" : "Not connected")}>
          <p>
            {ai.data?.model ?? "The model"}. {ai.data?.available ? "Replies come from the model." : "Replies use built-in rules and your own data, and are labelled offline."}
          </p>
        </Item>
        <Item name="ChatGPT, Claude and Grok bridge" on={bridge.data?.active === true} state={pending(bridge) ?? (bridge.data?.active ? "Available" : "Not active")}>
          {bridge.data?.active ? (
            <>
              <p>Read-only. An assistant you approve can read your goals and scheduled work, never your chats, Playbook, mail or calendar, and it cannot change anything. Each assistant asks you to sign in and approve first.</p>
              <p className="mt-2">In your assistant, add a custom connector (remote MCP server) with this address, then sign in and approve when asked:</p>
              <p className="mt-1 flex flex-wrap items-center gap-2">
                <code className="break-all rounded bg-muted px-2 py-1 text-xs text-foreground">{mcpUrl}</code>
                <button type="button" className="min-h-11 font-medium text-primary md:min-h-0" onClick={() => void navigator.clipboard.writeText(mcpUrl).then(() => toast.success("Address copied"))}>
                  Copy
                </button>
              </p>
            </>
          ) : (
            <p>Built but switched off. The read-only bridge for goals and scheduled work needs the app owner to turn on assistant sign-in and publish. Until then no outside assistant can sign in, and nothing from your account is reachable.</p>
          )}
        </Item>
      </ul>
    </PageContainer>
  );
}
