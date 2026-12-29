import { createFileRoute, Link } from "@tanstack/react-router";
import { BookOpen, CalendarClock, Mic, RefreshCw } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { Logo } from "@/components/Logo";
import { SampleDay } from "@/components/SampleDay";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: `${BRAND.name} — ${BRAND.tagline}` },
      { name: "description", content: BRAND.description },
      { property: "og:title", content: `${BRAND.name} — ${BRAND.tagline}` },
      { property: "og:description", content: BRAND.description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Landing,
});

const STEPS = [
  {
    icon: Mic,
    title: "Speak a goal",
    body: "Say it or type it. Your words become goal, task and time-block cards you can edit. Nothing is saved until you confirm.",
  },
  {
    icon: CalendarClock,
    title: "Get a day that fits",
    body: "Blocks are placed in the free time around your calendar: never in the past, never on top of a call, inside your working hours.",
  },
  {
    icon: RefreshCw,
    title: "Recover when it changes",
    body: "A meeting slips or a block is missed. Open tasks move to the next free slots and you see exactly what changed before you accept it.",
  },
];

function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5">
        <Link to="/" aria-label="Alpha Momentum home">
          <Logo />
        </Link>
        <nav className="flex items-center gap-1.5">
          <Link to="/auth" search={{ mode: "login" }} className="inline-flex h-9 items-center rounded-full px-3.5 text-sm font-medium hover:bg-muted">
            Sign in
          </Link>
          <Link to="/auth" search={{ mode: "signup" }} className="inline-flex h-9 items-center rounded-full bg-foreground px-4 text-sm font-medium text-background">
            Get started
          </Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-5xl px-5 pb-12 pt-12 md:pb-16 md:pt-20">
          <p className="text-sm font-medium text-primary">For founders, professionals and students with more to do than hours to do it</p>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight md:text-6xl">
            Speak a goal. Get a day that fits your calendar. Recover when it changes.
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted-foreground">
            Alpha Momentum is a coach you talk to. It turns what you say into a schedule you approve, then replans with you when the day goes sideways.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to="/auth" search={{ mode: "signup" }} className="inline-flex h-11 items-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground">
              Start with your first goal
            </Link>
            <a href="#example" className="inline-flex h-11 items-center rounded-full border border-border px-5 text-sm font-medium hover:bg-muted">
              Try the example
            </a>
          </div>
        </section>

        <section id="example" className="mx-auto max-w-5xl scroll-mt-6 px-5 pb-16">
          <div className="grid gap-8 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-12">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">Watch a plan absorb a moved meeting</h2>
              <p className="mt-3 text-muted-foreground">
                This is a made-up day, run through the same scheduling rules the app uses. Slip the client call and the open work is placed again around the new time. Finished work stays where it was.
              </p>
              <p className="mt-3 text-sm text-muted-foreground">In the app this uses your own tasks and, if you connect it, your Google Calendar.</p>
            </div>
            <SampleDay />
          </div>
        </section>

        <section className="border-y border-border">
          <div className="mx-auto grid max-w-5xl gap-px bg-border md:grid-cols-3">
            {STEPS.map((s, i) => (
              <div key={s.title} className="bg-background px-5 py-8 md:px-7 md:py-10">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <span className="font-mono">0{i + 1}</span>
                  <s.icon className="h-4 w-4 text-primary" />
                </div>
                <h3 className="mt-3 text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-5 py-16">
          <div className="grid gap-6 md:grid-cols-[auto_minmax(0,1fr)] md:gap-8">
            <BookOpen className="h-7 w-7 text-primary" />
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-tight">Coaching from your own Playbook</h2>
              <p className="mt-3 text-muted-foreground">
                Keep the methods you trust in a private library: add them by hand or import your notes. The coach looks up the most relevant entry for the moment and shows you which one it used, so advice comes from your way of working rather than generic tips.
              </p>
              <Link to="/auth" search={{ mode: "signup" }} className="mt-6 inline-flex h-11 items-center rounded-full bg-foreground px-6 text-sm font-medium text-background">
                Create your account
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-muted-foreground">
          <Logo />
          <p>Private beta. A productivity tool, not medical advice.</p>
        </div>
      </footer>
    </div>
  );
}
