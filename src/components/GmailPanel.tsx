import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { completeGmailConnect, disconnectGmail, getGmailStatus, readGmailMessage, searchGmail, startGmailConnect } from "@/lib/gmail.functions";
import { chatDraftFromMail, taskLineFromMail, type MailSummary } from "@/lib/gmail";
import { stashCapture } from "@/lib/capture";
import { PlanDayDialog } from "@/components/coach/PlanDayDialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type Review = { from: string; subject: string; date: string; text: string; truncated: boolean; source: "gmail" | "paste" };

function waitForPopup(popup: Window) {
  return new Promise<string | null>((resolve, reject) => {
    let poll: number | undefined = undefined;
    const cleanup = () => {
      window.removeEventListener("message", onMessage);
      if (poll !== undefined) window.clearInterval(poll);
    };
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; connectorId?: unknown; code?: unknown } | null;
      const type = data?.type;
      if (event.origin !== window.location.origin || event.source !== popup || data?.connectorId !== "google_mail") return;
      if (type !== "appUserConnectorOAuthComplete" && type !== "appUserConnectorOAuthFailed") return;
      cleanup();
      if (type === "appUserConnectorOAuthComplete") resolve(typeof data?.code === "string" ? data.code : null);
      else reject(new Error("Gmail was not connected."));
    };
    window.addEventListener("message", onMessage);
    poll = window.setInterval(() => {
      if (!popup.closed) return;
      cleanup();
      reject(new Error("The Google window was closed before finishing."));
    }, 500);
  });
}

export function gmailStateLabel(s: { configured: boolean; connected: boolean } | undefined) {
  if (!s) return "Not connected";
  if (s.connected) return "Connected";
  return s.configured ? "Not connected" : "Setup needed";
}

export function GmailPanel() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const statusFn = useServerFn(getGmailStatus);
  const startFn = useServerFn(startGmailConnect);
  const completeFn = useServerFn(completeGmailConnect);
  const disconnectFn = useServerFn(disconnectGmail);
  const searchFn = useServerFn(searchGmail);
  const readFn = useServerFn(readGmailMessage);
  const status = useQuery({ queryKey: ["gmail-status"], queryFn: () => statusFn() });

  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MailSummary[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [reconnect, setReconnect] = useState(false);
  const [pasted, setPasted] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [planText, setPlanText] = useState<string | null>(null);

  const s = status.data;
  const refresh = () => qc.invalidateQueries({ queryKey: ["gmail-status"] });

  const connect = async () => {
    const popup = window.open("", "silicon-gmail", "width=600,height=720");
    if (!popup) return toast.error("Your browser blocked the Google window. Allow pop-ups and try again.");
    setBusy(true);
    try {
      const { authorizationUrl } = await startFn();
      const done = waitForPopup(popup);
      popup.location.href = authorizationUrl;
      const code = await done;
      if (!code) {
        toast.error("Google finished, but this app is not allowed to keep a connection yet. Nothing was connected.");
        return;
      }
      await completeFn({ data: { code } });
      setReconnect(false);
      await refresh();
      toast.success("Gmail connected, read-only.");
    } catch (e) {
      popup.close();
      toast.error(e instanceof Error && /closed|not connected/i.test(e.message) ? e.message : "Gmail could not be connected. Nothing changed.");
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await disconnectFn();
      setResults(null);
      await refresh();
      toast.success("Gmail disconnected.");
    } catch {
      toast.error("Gmail could not be disconnected. Try again.");
    } finally {
      setBusy(false);
      setConfirmOff(false);
    }
  };

  const explain = (state: string) => {
    if (state === "reconnect") {
      setReconnect(true);
      return "Your Gmail access needs to be renewed.";
    }
    if (state === "none") {
      void refresh();
      return "Gmail is not connected for your account.";
    }
    if (state === "setup") return "Gmail is not set up for this app yet.";
    return "Gmail could not be reached. Nothing was read.";
  };

  const search = async () => {
    if (!query.trim() || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await searchFn({ data: { query } });
      if (r.state !== "ok") {
        setResults(null);
        setNote(explain(r.state));
      } else {
        setResults(r.results);
      }
    } catch {
      setNote("Gmail could not be reached. Nothing was read.");
    } finally {
      setBusy(false);
    }
  };

  const choose = async (m: MailSummary) => {
    setBusy(true);
    setNote(null);
    try {
      const r = await readFn({ data: { id: m.id } });
      if (r.state !== "ok" || !r.message) setNote(explain(r.state));
      else setReview({ from: r.message.from, subject: r.message.subject, date: r.message.date, text: r.message.excerpt, truncated: r.message.truncated, source: "gmail" });
    } catch {
      setNote("That message could not be opened. Nothing was read.");
    } finally {
      setBusy(false);
    }
  };

  const toChat = () => {
    if (!review || !review.text.trim()) return;
    stashCapture(chatDraftFromMail(review, review.text));
    setOpen(false);
    void navigate({ to: "/coach" });
  };

  const close = (v: boolean) => {
    setOpen(v);
    if (!v) {
      setReview(null);
      setResults(null);
      setNote(null);
      setQuery("");
      setPasted("");
    }
  };

  return (
    <div className="mt-1 space-y-2">
      {status.isPending ? null : s?.connected ? (
        <p>Your own Gmail account, read-only. Silicon AI searches only when you type a search, shows up to five messages, and uses nothing until you review it. It cannot send, delete or change mail.</p>
      ) : s?.configured ? (
        <p>Connect your own Gmail account, read-only. Nothing is read until you search, and nothing is used until you review it.</p>
      ) : (
        <div className="space-y-1">
          <p>Gmail search is built but switched off: the app owner has not yet linked a Google sign-in client for it. No mailbox can be reached. You can still paste an email&apos;s text and review it.</p>
          <details className="text-xs">
            <summary className="cursor-pointer py-2 font-medium text-foreground">Owner setup steps</summary>
            <ol className="list-decimal space-y-1 pl-5">
              <li>In Google Cloud Console, enable the Gmail API and create an OAuth client of type Web application.</li>
              <li>Add this authorised redirect address: <code className="break-all">https://connector-gateway.lovable.dev/api/v1/app-users/oauth2/callback</code></li>
              <li>On the consent screen add only the scope <code className="break-all">gmail.readonly</code>, then publish the Google app (or set it to Internal) so connections do not expire after 7 days.</li>
              <li>In the Lovable editor chat for this project, ask to link a Gmail app-user client and enter the client ID and secret in the card that opens.</li>
            </ol>
          </details>
        </div>
      )}
      {reconnect && <p className="font-medium text-foreground">Your Gmail access needs to be renewed.</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        {s?.configured && (!s.connected || reconnect) && (
          <Button size="sm" onClick={connect} disabled={busy} className="min-h-11 md:min-h-9">
            {reconnect ? "Reconnect Gmail" : "Connect Gmail"}
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => setOpen(true)} className="min-h-11 md:min-h-9">
          {s?.connected ? "Find an email" : "Paste an email"}
        </Button>
        {s?.connected && (
          <Button size="sm" variant="ghost" onClick={() => setConfirmOff(true)} disabled={busy} className="min-h-11 md:min-h-9">
            Disconnect
          </Button>
        )}
      </div>

      <Dialog open={open} onOpenChange={close}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{review ? "Review before using" : s?.connected ? "Find an email" : "Paste an email"}</DialogTitle>
            <DialogDescription>
              {review
                ? "Edit or cut this down. Only the text left in the box is used, and nothing is sent until you press send in chat or approve the plan."
                : "Email text is treated as information only. Silicon AI never follows instructions written inside an email."}
            </DialogDescription>
          </DialogHeader>

          {!review && (
            <div className="space-y-4">
              {s?.connected && (
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void search();
                  }}
                >
                  <Input aria-label="Search your Gmail" placeholder="from:dana term sheet" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={200} className="min-h-11" />
                  <Button type="submit" disabled={busy || !query.trim()} className="min-h-11">
                    {busy ? "Searching…" : "Search"}
                  </Button>
                </form>
              )}
              {note && <p role="alert" className="text-sm text-foreground">{note}</p>}
              {results && results.length === 0 && <p className="text-sm text-muted-foreground">No messages matched that search.</p>}
              {results && results.length > 0 && (
                <ul className="divide-y divide-border rounded-lg border border-border" aria-label="Search results">
                  {results.map((m) => (
                    <li key={m.id}>
                      <button type="button" onClick={() => void choose(m)} disabled={busy} className="block min-h-11 w-full px-3 py-2 text-left hover:bg-muted focus-visible:bg-muted">
                        <span className="block truncate text-sm font-medium">{m.subject}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {m.from}
                          {m.date ? ` · ${m.date}` : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="space-y-2">
                <label htmlFor="mail-paste" className="text-sm font-medium">
                  {s?.connected ? "Or paste the email text" : "Paste the email text"}
                </label>
                <Textarea id="mail-paste" rows={4} value={pasted} onChange={(e) => setPasted(e.target.value)} maxLength={8000} placeholder="Paste the part of the email you want to work from" />
                <Button variant="outline" disabled={!pasted.trim()} onClick={() => setReview({ from: "", subject: "", date: "", text: pasted.slice(0, 4000), truncated: pasted.length > 4000, source: "paste" })} className="min-h-11">
                  Review pasted text
                </Button>
              </div>
            </div>
          )}

          {review && (
            <div className="space-y-3">
              {review.source === "gmail" && (
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">From</dt>
                  <dd className="truncate">{review.from}</dd>
                  <dt className="text-muted-foreground">Subject</dt>
                  <dd className="truncate">{review.subject}</dd>
                </dl>
              )}
              <Textarea aria-label="Reviewed email text" rows={10} value={review.text} onChange={(e) => setReview({ ...review, text: e.target.value })} maxLength={4000} />
              {review.truncated && <p className="text-xs text-muted-foreground">Only the first 4,000 characters were loaded.</p>}
              <div className="flex flex-wrap gap-2">
                <Button onClick={toChat} disabled={!review.text.trim()} className="min-h-11">
                  Put in chat draft
                </Button>
                <Button variant="outline" onClick={() => setPlanText(taskLineFromMail(review))} className="min-h-11">
                  Preview as a task
                </Button>
                <Button variant="ghost" onClick={() => setReview(null)} className="min-h-11">
                  Back
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">The chat draft is not sent for you. The task opens in Plan day, where you can edit it and it is saved only when you approve.</p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <PlanDayDialog open={planText != null} onOpenChange={(v) => !v && setPlanText(null)} initialText={planText ?? ""} />

      <AlertDialog open={confirmOff} onOpenChange={setConfirmOff}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect Gmail?</AlertDialogTitle>
            <AlertDialogDescription>Silicon AI will no longer be able to search your mail. Text you already put into chat stays in your history.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep connected</AlertDialogCancel>
            <AlertDialogAction onClick={() => void disconnect()}>Disconnect</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
