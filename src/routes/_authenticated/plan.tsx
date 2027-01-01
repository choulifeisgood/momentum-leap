import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { MORE_NAV, PLAN_NAV } from "@/components/nav";
import { PageContainer, PageHeader } from "@/components/AppShell";

export const Route = createFileRoute("/_authenticated/plan")({
  head: () => ({
    meta: [
      { title: "Plan — Silicon AI" },
      { name: "description", content: "Your schedule, calendar, goals and progress in one place." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Plan — Silicon AI" },
      { property: "og:description", content: "Your schedule, calendar, goals and progress in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PlanHub,
});

function PlanHub() {
  return (
    <PageContainer>
      <PageHeader title="Plan" description="Your schedule, calendar, goals and progress." />
      <ul className="divide-y divide-border rounded-xl border border-border">
        {PLAN_NAV.map((item) => (
          <li key={item.to}>
            <Link to={item.to} className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 hover:bg-accent focus-visible:bg-accent focus-visible:outline-hidden">
              <item.icon className="h-5 w-5 shrink-0 text-muted-foreground" />
              <span className="min-w-0">
                <span className="block font-medium">{item.label}</span>
                <span className="block text-sm text-muted-foreground">{item.detail}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>

      <p className="mt-4 max-w-2xl text-sm text-muted-foreground">
        A connected calendar is the source of truth for your time: its events are treated as fixed and work is planned around them.{" "}
        <Link to="/connections" className="font-medium text-foreground underline underline-offset-2">
          Connect accounts
        </Link>
      </p>

      <h2 className="mb-2 mt-10 text-sm font-medium text-muted-foreground">More tools</h2>
      <ul className="grid gap-x-6 sm:grid-cols-2">
        {MORE_NAV.map((item) => (
          <li key={item.to}>
            <Link to={item.to} className="flex min-h-11 items-center gap-2.5 rounded-lg px-2 text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-hidden">
              <item.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </PageContainer>
  );
}
