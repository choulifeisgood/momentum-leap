import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { BookOpen, CalendarClock, MessageSquare, RefreshCw } from "lucide-react";
import { stashCapture, takeCaptureHash } from "@/lib/capture";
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
    icon: MessageSquare,
    title: "Say what changed",
    body: "Dictate or type the outcome, the decision or the commitment that just moved. You get a concrete next move and, when there is something to schedule, a block you can edit. Chat saves automatically. Review the proposed block before adding it to your schedule.",
  },
  {
    icon: CalendarClock,
    title: "Approve a plan that fits",
    body: "Several tasks at once, with lengths, deadlines and fixed calls, are placed in the time you actually have. You see what fits, what clashes and exactly what did not fit.",
  },
  {
    icon: RefreshCw,
    title: "Follow through, or recover",
    body: "Start, pause and finish from your schedule. When a meeting overruns, you can replan the open work and review the changes before accepting them.",
  },
];

function Landing() {
  const navigate = useNavigate();
  // Text handed over in the address becomes an unsent draft in chat; the hash is removed at once.
  useEffect(() => {
    const captured = takeCaptureHash();
    if (!captured) return;
    stashCapture(captured);
    navigate({ to: "/coach" });
  }, [navigate]);

  return (
    <div className="min-h-screen bg-sidebar">
      <header className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5">
        <Link to="/" aria-label="Silicon AI home">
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
          <p className="text-sm font-medium text-primary">For founders, executives and ambitious professionals</p>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight md:text-6xl">
            Make the call. Protect the time. Follow through when the day moves.
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted-foreground">
            Silicon AI is an execution and decision partner you talk to. Tell it the outcome or the commitment that changed; it suggests a concrete method and a plan against your commitments. Your conversation is saved privately to your account as you go; goals, tasks and time blocks are saved only when you approve them, and nothing is booked or sent for you.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to="/auth" search={{ mode: "signup" }} className="inline-flex h-11 items-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground">
              Start a conversation
            </Link>
            <a href="#example" className="inline-flex h-11 items-center rounded-full border border-border px-5 text-sm font-medium hover:bg-muted">
              Try the example
            </a>
          </div>
        </section>

        <section id="example" className="mx-auto max-w-5xl scroll-mt-6 px-5 pb-16">
          <div className="grid gap-8 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-12">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">An investor meeting runs 30 minutes over</h2>
              <p className="mt-3 text-muted-foreground">
                This is a made-up afternoon, run through the same scheduling rules the app uses. Let the investor meeting overrun: the proposal block shifts, and the customer demo stays exactly where it is because it is fixed.
              </p>
              <p className="mt-3 text-sm text-muted-foreground">In the app this runs on your own commitments and, if you connect it, your Google Calendar.</p>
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
              <h2 className="text-2xl font-semibold tracking-tight">Methods, not generic tips</h2>
              <p className="mt-3 text-muted-foreground">
                When an answer draws on a method, it names the method and where it came from. Keep your own in a private Playbook: add them by hand or import your notes, and Silicon cites the entry it drew on.
              </p>
              <Link to="/auth" search={{ mode: "signup" }} className="mt-6 inline-flex h-11 items-center rounded-full bg-foreground px-6 text-sm font-medium text-background">
                Create your account
              </Link>
            </div>
          </div>
        </section>
      </main>

      <section aria-labelledby="live-now" className="border-t border-border">
        <div className="mx-auto max-w-5xl px-5 py-12">
          <h2 id="live-now" className="text-2xl font-semibold tracking-tight">What works today</h2>
          <ul className="mt-4 grid gap-3 text-sm leading-relaxed text-muted-foreground md:grid-cols-2">
            <li><span className="font-medium text-foreground">Chat, planning and scheduling</span> work without connecting anything, on the website and in the phone app, with the same account.</li>
            <li><span className="font-medium text-foreground">Google Calendar, Gmail and Google Docs</span> can each be connected with your own Google account. Gmail search and Docs are read-only and run only when you search. Sending an email or changing a calendar event is a separate step that happens only after you review the exact change and confirm it. The Connections page shows what is actually connected for you.</li>
            <li><span className="font-medium text-foreground">The Gemini language model is optional.</span> It is off until you turn it on and may be unavailable. Without it, replies come from fixed rules and your own data, and say so.</li>
            <li><span className="font-medium text-foreground">ChatGPT, Claude and other assistants</span> can be given read-only access to your goals, tasks and schedule. Each one signs in as you and needs your approval, and you can pause or disconnect it in Connections. It cannot read your chats, mail or calendar, or change anything.</li>
          </ul>
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-muted-foreground">
          <Logo />
          <p>
            Private beta. Not financial, legal or medical advice.{" "}
            <Link to="/privacy" className="inline-flex min-h-11 items-center font-medium text-foreground underline-offset-2 hover:underline md:min-h-0">
              Privacy
            </Link>{" "}
            <Link to="/support" className="inline-flex min-h-11 items-center font-medium text-foreground underline-offset-2 hover:underline md:min-h-0">
              Support
            </Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
