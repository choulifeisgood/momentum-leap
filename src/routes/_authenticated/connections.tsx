import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCalendarStatus } from "@/lib/calendar.functions";
import { getAiStatus } from "@/lib/coach.functions";
import { PageContainer, PageHeader } from "@/components/AppShell";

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
        <h2 className="text-base font-semibold">{name}</h2>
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
  const ai = useQuery({ queryKey: ["ai-status"], queryFn: () => aiFn() });
  const pending = (q: { isPending: boolean; isError: boolean }) => (q.isPending ? "Checking…" : q.isError ? "Couldn't check" : null);

  return (
    <PageContainer>
      <PageHeader title="Connections" description="What Silicon AI can reach right now. Each status is checked live, not assumed." />
      <ul className="divide-y divide-border border-y border-border">
        <Item name="Google Calendar" on={cal.data?.connected === true} state={pending(cal) ?? (cal.data?.connected ? "Connected" : "Not connected")}>
          <p>Your own account, used to plan around real busy time. Events are added to Google only when you press the button on a block.</p>
          <Link to="/calendar" className="mt-1 inline-flex min-h-11 items-center font-medium text-primary md:min-h-0">
            {cal.data?.connected ? "Manage or disconnect" : "Connect in Calendar"}
          </Link>
        </Item>
        <Item name="Calendar file and mail draft" on state="Always available">
          <p>Plan day can hand you a calendar file and an editable mail draft without connecting anything. You send or import them yourself.</p>
        </Item>
        <Item name="Gmail" on={false} state="Not connected">
          <p>Importing reviewed emails is not built yet. Silicon AI cannot read or send mail.</p>
        </Item>
        <Item name="Language model" on={ai.data?.available === true} state={pending(ai) ?? (ai.data?.available ? "Connected" : "Not connected")}>
          <p>
            {ai.data?.model ?? "The model"}. {ai.data?.available ? "Replies come from the model." : "Replies use built-in rules and your own data, and are labelled offline."}
          </p>
        </Item>
        <Item name="ChatGPT, Claude and Grok bridge" on={false} state="Not active">
          <p>The bridge that lets other assistants read from Silicon AI is not built yet. No outside assistant has access to your account.</p>
        </Item>
      </ul>
    </PageContainer>
  );
}
