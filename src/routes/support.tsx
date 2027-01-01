import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/Logo";
import { BRIDGE_NEVER, BRIDGE_TOOLS, MCP_URL } from "@/lib/bridge";

const DESCRIPTION =
  "How to get started with Silicon AI, connect your accounts and other assistants, fix common problems and send feedback.";

export const Route = createFileRoute("/support")({
  head: () => ({
    meta: [
      { title: "Support — Silicon AI" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Support — Silicon AI" },
      { property: "og:description", content: DESCRIPTION },
    ],
  }),
  component: SupportPage,
});

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-10">
      <h2 id={id} className="text-xl font-semibold tracking-tight">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-muted-foreground [&_a]:font-medium [&_a]:text-primary [&_a]:underline-offset-2 hover:[&_a]:underline [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

function SupportPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-5 py-5">
        <Link to="/" aria-label="Silicon AI home">
          <Logo />
        </Link>
        <Link
          to="/auth"
          search={{ mode: "login" }}
          className="inline-flex min-h-11 items-center text-sm font-medium text-foreground underline-offset-2 hover:underline"
        >
          Sign in
        </Link>
      </header>
      <main className="mx-auto max-w-3xl px-5 pb-16">
        <h1 className="text-3xl font-semibold tracking-tight">Support</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
          Short instructions for the things people ask about most. Silicon AI is in private beta.
        </p>

        <Section id="start" title="Getting started">
          <ol>
            <li>Create an account or sign in, then answer the short setup questions.</li>
            <li>
              In Chat, say what has to happen today. You get a concrete next move and, when there is something to
              schedule, a block you can edit.
            </li>
            <li>
              Chat saves automatically. A suggested goal, task or block is added to your schedule only after you approve
              it.
            </li>
            <li>
              Use Plan for your schedule, goals and progress, and Brief me in Chat for a summary of the sources you
              switched on.
            </li>
          </ol>
        </Section>

        <Section id="accounts" title="Connecting Google Calendar, Gmail and Docs">
          <ul>
            <li>
              Open Connections after signing in. Each account is connected separately with your own Google sign-in, and
              each shows its live status.
            </li>
            <li>
              Reading is read-only. Sending an email or changing a calendar event happens only after you review the
              exact change and confirm it.
            </li>
            <li>To stop access, press Disconnect for that account in Connections.</li>
            <li>If Google says access needs renewing, connect that account again from Connections.</li>
          </ul>
        </Section>

        <Section id="assistants" title="Connecting ChatGPT or Claude">
          <p>
            Silicon AI provides six read-only tools. Public directory listings are not yet available. Use the custom
            connector setup below if your assistant supports it.
          </p>
          <p>
            Another assistant can read a limited part of your Silicon AI account after you approve it. Each assistant
            signs in as you; there is no shared account.
          </p>
          <ol>
            <li>
              In the assistant, open its connector settings and add a custom connector (a remote MCP server). Whether
              this is offered depends on your plan with that assistant.
            </li>
            <li>
              Use this address:{" "}
              <code className="break-all rounded bg-muted px-2 py-1 text-xs text-foreground">{MCP_URL}</code>
            </li>
            <li>Choose sign-in (OAuth) if asked. You are sent to Silicon AI to sign in and press Allow or Deny.</li>
            <li>Try it by asking: "Use Silicon AI to list my goals."</li>
          </ol>
          <p>What an approved assistant can do:</p>
          <ul>
            {BRIDGE_TOOLS.map((t) => (
              <li key={t.name}>
                <span className="text-foreground">{t.title}:</span> {t.reads}
              </li>
            ))}
          </ul>
          <p>{BRIDGE_NEVER}</p>
          <p>
            In Connections you can pause all assistants with one switch, disconnect a single assistant, and run a
            read-only check that shows counts only.
          </p>
        </Section>

        <Section id="problems" title="Common problems">
          <ul>
            <li>
              <span className="text-foreground">Forgot your password:</span> use{" "}
              <Link to="/auth" search={{ mode: "forgot" }}>
                Forgot password
              </Link>
              . If the link in the email has expired, ask for a new one.
            </li>
            <li>
              <span className="text-foreground">Replies are labelled offline:</span> the optional language model is off
              or unavailable. Replies then come from fixed rules and your own data. You can turn the model on in
              Settings if it is offered to you.
            </li>
            <li>
              <span className="text-foreground">An assistant says it can't connect:</span> check the address above, make
              sure assistants are not paused in Connections, then remove the connector in the assistant and add it again
              so it asks for your approval.
            </li>
            <li>
              <span className="text-foreground">A block clashes with a meeting:</span> connected calendar events are
              treated as fixed. Use Replan in Chat or move the block in Plan.
            </li>
            <li>
              <span className="text-foreground">Export or delete your data:</span> both are in Settings. The{" "}
              <Link to="/privacy">Privacy page</Link> explains what is stored.
            </li>
          </ul>
        </Section>

        <Section id="feedback" title="Send feedback or report a problem">
          <p>
            For account or privacy help, email{" "}
            <a href="mailto:gotowardyourgoal@gmail.com" className="underline">
              gotowardyourgoal@gmail.com
            </a>
            . Signed-in customers can also write to us on the <Link to="/feedback">Feedback page</Link>. Say what you
            were doing, what you expected and what happened. Please don't include passwords or private documents.
          </p>
        </Section>
      </main>
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-muted-foreground">
          <Logo />
          <p>
            <Link
              to="/privacy"
              className="inline-flex min-h-11 items-center font-medium text-foreground underline-offset-2 hover:underline md:min-h-0"
            >
              Privacy
            </Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
