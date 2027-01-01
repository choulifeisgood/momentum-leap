import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/Logo";
import { BRIDGE_NEVER } from "@/lib/bridge";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy — Silicon AI" },
      {
        name: "description",
        content:
          "What Silicon AI stores, what it sends to other services and when, and how to export or delete your data.",
      },
      { property: "og:title", content: "Privacy — Silicon AI" },
      {
        property: "og:description",
        content:
          "What Silicon AI stores, what it sends to other services and when, and how to export or delete your data.",
      },
    ],
  }),
  component: PrivacyPage,
});

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-10">
      <h2 id={id} className="text-xl font-semibold tracking-tight">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-muted-foreground [&_a]:font-medium [&_a]:text-primary [&_a]:underline-offset-2 hover:[&_a]:underline [&_li]:ml-5 [&_li]:list-disc [&_strong]:font-medium [&_strong]:text-foreground [&_ul]:space-y-2">
        {children}
      </div>
    </section>
  );
}

function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-5 py-5">
        <Link to="/" aria-label="Silicon AI home">
          <Logo />
        </Link>
        <Link to="/auth" className="inline-flex min-h-11 items-center text-sm font-medium text-primary">
          Sign in
        </Link>
      </header>
      <main className="mx-auto max-w-3xl px-5 pb-20 pt-6">
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Privacy</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
          This page describes what Silicon AI does with your information on the website and in the phone app. Silicon AI
          is in private beta. It is a planning tool, not financial, legal or medical advice.
        </p>

        <Section id="stored" title="What is stored in your account">
          <ul>
            <li>
              <strong>Chats.</strong> Every message you send and every reply is saved to your account automatically,
              exactly as written, so your history is there on your other devices. Earlier replies replaced by Retry are
              kept with the message.
            </li>
            <li>
              <strong>Goals, tasks and time blocks.</strong> These are saved only when you approve a suggestion or a day
              plan, or enter them yourself. Silicon AI does not schedule anything on its own.
            </li>
            <li>
              <strong>
                Check-ins, recovery plans, milestones, feedback, Playbook entries and your profile and settings
              </strong>
              , as you enter them.
            </li>
            <li>
              <strong>Your sign-in.</strong> Your email address and, if you use a password, a protected form of it. If
              you sign in with Google, Google tells us your name, email address and profile picture.
            </li>
          </ul>
          <p>
            Your rows are readable only by your own signed-in account. The people who operate Silicon AI and its hosting
            can access stored data when needed to run and fix the service.
          </p>
          <p>Data is kept until you delete it or delete your account.</p>
        </Section>

        <Section id="device" title="What is kept on your device">
          <ul>
            <li>Your sign-in session, so you stay signed in.</li>
            <li>
              A message that could not be sent, so it is not lost and is not sent twice. It is removed once it is
              delivered and cleared when you sign out.
            </li>
            <li>Small display choices, such as whether the sidebar is open.</li>
            <li>On the phone, reminders you have turned on are scheduled on the phone itself.</li>
          </ul>
        </Section>

        <Section id="ai" title="The language model is optional">
          <p>
            Gemini features are for adults aged 18 or older. When you enable them, the app stores your confirmation in
            account metadata without asking for a birth date. Replies can be written by Google&apos;s Gemini 3.5
            Flash-Lite model. This is <strong>off until you turn it on</strong> in Settings, and it also has to be
            enabled by the operator of Silicon AI, so it may be unavailable even after you turn it on.
          </p>
          <ul>
            <li>
              When it is in use, your message, recent messages in that chat and the planning context for it (such as
              your goals, today&apos;s tasks, busy times and matching Playbook entries) are sent to Google to write the
              reply.
            </li>
            <li>
              When it is off or unavailable, nothing is sent. Replies are built from fixed rules and your own data, and
              are labelled as rules-based or offline.
            </li>
            <li>
              For a founder rehearsal, pressing the preview button sends the saved guidance preview and sample situation
              to Gemini. No personal account sources are included in that rehearsal.
            </li>
            <li>The model only suggests. A goal, task or time block is saved only after you approve it.</li>
          </ul>
        </Section>

        <Section id="reference" title="Screen, selected text and research">
          <p>
            Screen capture uses the browser’s own chooser and stops after one frame. The preview stays in the tab until
            you choose to send the frame to Gemini. Silicon AI does not save the image. Selected text and findings go
            into a draft only when you add them. Sending that draft stores it in your chat.
          </p>
          <p>
            Research sends a question you enter separately to Gemini with Google Search. The research request does not
            include your conversation, inbox, screen or founder notes. Leave private information out of the public
            query.
          </p>
          <p>
            Approve all selects all brief sources. It cannot authorize a Google account, send email or grant screen
            access. The option to include fresh summaries in a Gemini conversation is separate. Source changes do not
            erase messages already saved or details already present in this thread.
          </p>
        </Section>
        <Section id="voice" title="Voice">
          <p>
            The microphone is used only while you are dictating, after you tap it, and is released when you stop or
            cancel. The words appear in the message box for you to edit; nothing is sent until you press send. Silicon
            AI does not store audio.
          </p>
          <ul>
            <li>
              Dictation normally uses the speech recognition built into your browser or phone. Depending on the browser
              or phone, its maker may process the audio on its own servers.
            </li>
            <li>
              On the website, if the language model is in use for your account, a recording may instead be sent to
              Google&apos;s Gemini model to be turned into text, and is then discarded.
            </li>
          </ul>
        </Section>

        <Section id="connections" title="Accounts you connect">
          <p>
            Each connection is optional, is made with your own Google account, and can be removed at any time on the
            Connections page. The Connections page shows whether each one is actually connected for you right now.
          </p>
          <ul>
            <li>
              <strong>Google Calendar.</strong> Read to see when you are busy so plans avoid those times, and to show
              you the events in the calendars and dates you choose. Events are not stored by Silicon AI. An event is
              created, changed or cancelled only when you review that exact change and confirm it; a change is refused
              if the event was edited elsewhere in the meantime, and Google emails guests only if you tick that option.
              Adding a guest puts the event on that person&apos;s calendar even without an email.
            </li>
            <li>
              <strong>Gmail, reading (optional).</strong> Searched only when you type a search. Up to five results are
              shown; the text of the message you pick is shown for you to review and is used only if you put it in a
              chat draft, a task or a reply you write.
            </li>
            <li>
              <strong>Gmail, drafts and sending (optional, separate permission).</strong> If you allow it, Silicon AI
              can save an email you wrote to your own Gmail Drafts, update that draft, and send it. It sends only after
              you review the exact recipients, subject and text and press Send now, and never on its own. The text of a
              draft passes through to Gmail and is not stored by Silicon AI. It cannot delete or label mail. Nothing
              written in an email, a document or a chat reply can approve a send for you.
            </li>
            <li>
              <strong>Google Docs (read-only).</strong> File names and dates in your Drive are searched only when you
              type a document name; the one document you pick is opened for you to review. Silicon AI cannot edit, share
              or delete files.
            </li>
            <li>
              <strong>Your brief (optional, each source off until you switch it on).</strong> When you press Brief me,
              or open chat with refresh-on-open switched on, Silicon AI reads the sources you chose at that moment:
              calendar events until the end of tomorrow, the sender, subject, date and preview of up to 8 recent
              messages in the Gmail labels and day range you picked, the opening text of up to 3 documents you selected,
              your own recent chat messages, goals and tasks, and conversations you imported. It does not scan your
              accounts in the background. Building a brief uses rules on our server and does not send it to a model,
              save its contents or log them. If you also choose to include brief summaries in chat with Gemini, each new
              message can send Google fresh summaries from enabled sources, including email and document information.
              Replies may include those details and are saved to your chat. Turn off the checkbox to stop including
              fresh summaries. We store only your choices and the time of the last check. If you put the brief in the
              message box and send it, that message is treated like any other chat message.
            </li>
            <li>
              <strong>Imported conversations (one-time, your choice).</strong> A ChatGPT, Claude, WhatsApp or Messenger
              export you choose is read in your browser. Only the conversations you select are saved to your account,
              cut to 20,000 characters each, and only when you press Save. It is a one-time copy with no ongoing
              connection to those services. You can open, search, remove or clear them at any time in Connections.
            </li>
            <li>
              <strong>Your context stays yours.</strong> Your choices, imports, mail, documents, calendar and chats are
              visible only to your own sign-in. They are never shown to other customers, never added to the founder's
              teaching material, and never used to train a model.
            </li>
          </ul>
          <p>
            Mail and document text is not copied into your account unless you put it into a chat or a task yourself. For
            each connection, an encrypted access key is stored on the server so Silicon AI can reach that account on
            your behalf; it is removed when you disconnect.
          </p>
          <p>
            <strong>Other assistants (optional, read-only).</strong> You can let an assistant such as ChatGPT or Claude
            read a limited part of your account. Each assistant signs in as you and you approve it on a Silicon AI page;
            there is no shared account and none is approved in advance. An approved assistant can read your goals, your
            tasks and scheduled blocks, free time worked out from those blocks, a brief built from your goals and tasks,
            and the short public part of an approved founder method. It can also prepare a plan preview and a link; the
            plan is saved only if you open it in Silicon AI and approve it. {BRIDGE_NEVER} What you share is then
            handled by that assistant under its own terms. In Connections you can pause all assistants or disconnect
            one; disconnecting ends its access immediately.
          </p>
        </Section>

        <Section id="methods" title="Methods and training">
          <p>
            Silicon AI&apos;s default methods are written by its founder. Your chats, mail, documents and Playbook are
            not used to write those methods and are not shared with other customers.
          </p>
        </Section>

        <Section id="analytics" title="Visit statistics and cookies">
          <p>
            Lovable, which hosts this site, counts visits for us on the published website. It uses no cookies, stores
            nothing on your device, doesn&apos;t keep IP addresses and doesn&apos;t identify visitors. Lovable collects
            this data for us.{" "}
            <a href="https://lovable.dev/privacy" target="_blank" rel="noreferrer noopener">
              Lovable&apos;s privacy policy
            </a>{" "}
            explains how it handles it.
          </p>
          <p>
            It records the pages visited, where visitors came from, their country, browser, operating system and device
            type, how long they stay, how fast pages load, errors, and which buttons and links are clicked. Detailed
            data is kept for 90 days and daily summaries for a year.
          </p>
          <p>
            We record clicks and other actions for every visitor, unless your browser sends a Global Privacy Control
            signal. We count basic visit statistics for every visitor: pages visited, time on page, page speed and
            errors. This uses no cookies and doesn&apos;t identify you.
          </p>
          <p>
            Our hosting provider sets one strictly necessary cookie. It makes sure every page you load comes from the
            same version of the site. It holds no information about you and expires within 7 days.
          </p>
          <p>The website loads its typeface from Google Fonts, so your browser contacts Google to fetch it.</p>
        </Section>

        <Section id="rights" title="Export and delete">
          <ul>
            <li>
              <strong>Export.</strong> Settings on the website downloads a file with everything saved in your account,
              including every message exactly as written and earlier replies. A single chat can also be exported from
              its menu. Exports are saved to your device and sent nowhere else.
            </li>
            <li>
              <strong>Delete a chat.</strong> Deleting a chat removes it and its messages after you confirm.
            </li>
            <li>
              <strong>Delete your account.</strong> Settings on the website ends access to your connected accounts,
              removes your data and then removes your sign-in. If a step fails you are told, and pressing delete again
              finishes it. This cannot be undone.
            </li>
          </ul>
        </Section>

        <Section id="contact" title="Questions">
          <p>
            While signed in, use the Feedback page to send a question or a privacy request to the people who run Silicon
            AI.
          </p>
        </Section>
      </main>
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-muted-foreground">
          <Link to="/" className="inline-flex min-h-11 items-center">
            Silicon AI home
          </Link>
          <p>
            Private beta.{" "}
            <Link
              to="/support"
              className="inline-flex min-h-11 items-center font-medium text-foreground underline-offset-2 hover:underline md:min-h-0"
            >
              Support
            </Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
