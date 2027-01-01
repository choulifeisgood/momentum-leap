import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { completeGmailConnect, getGmailStatus, saveGmailDraft, sendGmailDraft, startGmailConnect } from "@/lib/gmail.functions";
import { checkDraft, reviewLines, type CleanDraft, type ReplyRef } from "@/lib/gmailCompose";
import { waitForConsent } from "@/lib/googlePopup";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type MailPrefill = { to?: string; subject?: string; body?: string; reply?: ReplyRef | null };
type Fields = { to: string; cc: string; bcc: string; subject: string; body: string };

const STATE_TEXT: Record<string, string> = {
  setup: "Gmail is not set up for this app yet. Nothing was written.",
  none: "Gmail is not connected for your account. Nothing was written.",
  permission: "Silicon AI is not allowed to write drafts or send from your Gmail. Allow it below, or use your own mail app.",
  denied: "Google refused this for your account. Nothing was sent.",
  gone: "That draft is no longer in Gmail: it was already sent or was deleted there. Nothing was sent now.",
  invalid: "Gmail did not accept the draft. Check the addresses and try again.",
  error: "Gmail could not be reached. Nothing was sent.",
};

/** Write, save to Gmail Drafts, then send only after confirming the exact recipients and text. Opened only by the person. */
export function MailComposeDialog({ open, onOpenChange, prefill }: { open: boolean; onOpenChange: (v: boolean) => void; prefill?: MailPrefill | null }) {
  const qc = useQueryClient();
  const statusFn = useServerFn(getGmailStatus);
  const startFn = useServerFn(startGmailConnect);
  const completeFn = useServerFn(completeGmailConnect);
  const saveFn = useServerFn(saveGmailDraft);
  const sendFn = useServerFn(sendGmailDraft);
  const status = useQuery({ queryKey: ["gmail-status"], queryFn: () => statusFn(), enabled: open });
  const s = status.data;

  const [f, setF] = useState<Fields>({ to: "", cc: "", bcc: "", subject: "", body: "" });
  const [reply, setReply] = useState<ReplyRef | null>(null);
  const [more, setMore] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [savedAs, setSavedAs] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<CleanDraft | null>(null);
  const [sent, setSent] = useState<Array<{ label: string; value: string }> | null>(null);

  useEffect(() => {
    if (!open) return;
    setF({ to: prefill?.to ?? "", cc: "", bcc: "", subject: prefill?.subject ?? "", body: prefill?.body ?? "" });
    setReply(prefill?.reply ?? null);
    setMore(false);
    setDraftId(null);
    setSavedAs(null);
    setNote(null);
    setProblems([]);
    setConfirm(null);
    setSent(null);
  }, [open, prefill]);

  const input = { ...f, reply };
  const fingerprint = JSON.stringify(input);
  const set = (k: keyof Fields) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const mailto = `mailto:${encodeURIComponent(f.to)}?subject=${encodeURIComponent(f.subject)}&body=${encodeURIComponent(f.body)}${f.cc ? `&cc=${encodeURIComponent(f.cc)}` : ""}${f.bcc ? `&bcc=${encodeURIComponent(f.bcc)}` : ""}`;

  const allow = async () => {
    const popup = window.open("", "silicon-gmail", "width=600,height=720");
    if (!popup) return void toast.error("Your browser blocked the Google window. Allow pop-ups and try again.");
    setBusy(true);
    const access = { read: s?.read === true, compose: true };
    try {
      const { authorizationUrl } = await startFn({ data: { access } });
      const done = waitForConsent(popup, "google_mail");
      popup.location.href = authorizationUrl;
      const code = await done;
      if (!code) return void toast.error("Google finished, but no connection could be kept. Nothing changed.");
      await completeFn({ data: { code, access } });
      await qc.invalidateQueries({ queryKey: ["gmail-status"] });
      setNote(null);
      toast.success("Gmail drafts and sending allowed.");
    } catch (e) {
      popup.close();
      toast.error(e instanceof Error && /closed|did not finish/i.test(e.message) ? e.message : "Gmail could not be connected. Nothing changed.");
    } finally {
      setBusy(false);
    }
  };

  /** Writes the current text to Gmail Drafts. Returns the draft id, or null with the reason shown. */
  const save = async (): Promise<string | null> => {
    setBusy(true);
    setNote(null);
    setProblems([]);
    try {
      const r = await saveFn({ data: { draft: input, draftId } });
      if (r.state !== "ok" || !r.draftId) {
        if (r.state === "gone") setDraftId(null);
        setProblems(r.problems);
        setNote(r.state === "gone" ? "That draft is no longer in Gmail. Save again to create a new one." : r.problems.length ? null : (STATE_TEXT[r.state] ?? STATE_TEXT["error"] ?? ""));
        return null;
      }
      setDraftId(r.draftId);
      setSavedAs(fingerprint);
      return r.draftId;
    } catch {
      setNote("Gmail could not be reached. Nothing was written.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const review = async () => {
    const checked = checkDraft(input, true);
    if (!checked.ok) return void setProblems(checked.problems);
    const id = draftId && savedAs === fingerprint ? draftId : await save();
    if (id) setConfirm(checked.draft);
  };

  const send = async () => {
    if (!draftId || !confirm) return;
    setBusy(true);
    try {
      const r = await sendFn({ data: { draft: input, draftId, confirmed: true } });
      setConfirm(null);
      if (r.state !== "ok") {
        setProblems(r.problems);
        if (r.state === "gone") setDraftId(null);
        setNote(r.problems.length ? null : (STATE_TEXT[r.state] ?? STATE_TEXT["error"] ?? ""));
        return;
      }
      setSent(r.sent);
    } catch {
      setConfirm(null);
      // The request may or may not have reached Gmail, so the person is told to look before trying again.
      setNote("The connection dropped while sending. Check your Gmail Sent folder before trying again.");
    } finally {
      setBusy(false);
    }
  };

  const canWrite = s?.connected === true && s.compose;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{sent ? "Email sent" : reply ? "Reply by email" : "Write an email"}</DialogTitle>
            <DialogDescription>
              {sent ? "Gmail accepted this message from your account." : "Nothing is sent until you review the exact recipients and text and press Send now. Saving puts the draft in your own Gmail Drafts."}
            </DialogDescription>
          </DialogHeader>

          {sent ? (
            <div className="space-y-3">
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
                {sent.map((l) => (
                  <div key={l.label} className="contents">
                    <dt className="text-muted-foreground">{l.label}</dt>
                    <dd className="break-words">{l.value}</dd>
                  </div>
                ))}
              </dl>
              <Button className="min-h-11" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </div>
          ) : (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void review();
              }}
            >
              {status.isPending ? null : !canWrite ? (
                <div className="rounded-lg border border-border p-3 text-sm">
                  <p>
                    {!s?.configured
                      ? "Gmail is not set up for this app yet, so drafts cannot be saved to Gmail from here. You can still write the email and open it in your own mail app."
                      : s.connected
                        ? "Your Gmail is connected for reading only. To save drafts and send, allow that separately. It lets Silicon AI create, edit and send drafts you approve; it does not allow deleting mail."
                        : "To save drafts and send from here, connect your own Gmail for drafts and sending. It does not include reading your mail unless you allow that separately."}
                  </p>
                  {s?.configured && (
                    <Button type="button" size="sm" className="mt-2 min-h-11 md:min-h-9" disabled={busy} onClick={() => void allow()}>
                      Allow drafts and sending
                    </Button>
                  )}
                </div>
              ) : null}

              <div>
                <Label htmlFor="mc-to">To</Label>
                <Input id="mc-to" className="min-h-11" value={f.to} onChange={set("to")} placeholder="name@company.com, another@company.com" autoComplete="off" inputMode="email" />
              </div>
              {more ? (
                <>
                  <div>
                    <Label htmlFor="mc-cc">Cc</Label>
                    <Input id="mc-cc" className="min-h-11" value={f.cc} onChange={set("cc")} autoComplete="off" />
                  </div>
                  <div>
                    <Label htmlFor="mc-bcc">Bcc</Label>
                    <Input id="mc-bcc" className="min-h-11" value={f.bcc} onChange={set("bcc")} autoComplete="off" />
                  </div>
                </>
              ) : (
                <button type="button" className="min-h-11 text-sm font-medium text-primary underline-offset-2 hover:underline md:min-h-0" onClick={() => setMore(true)}>
                  Add Cc or Bcc
                </button>
              )}
              <div>
                <Label htmlFor="mc-subject">Subject</Label>
                <Input id="mc-subject" className="min-h-11" value={f.subject} onChange={set("subject")} maxLength={250} />
              </div>
              <div>
                <Label htmlFor="mc-body">Message</Label>
                <Textarea id="mc-body" rows={9} value={f.body} onChange={set("body")} maxLength={20000} />
              </div>
              {reply && <p className="text-xs text-muted-foreground">This will be sent as a reply in the original conversation.</p>}

              {problems.length > 0 && (
                <ul role="alert" className="list-disc space-y-1 pl-5 text-sm text-destructive">
                  {problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
              {note && (
                <p role="alert" className="text-sm text-foreground">
                  {note}
                </p>
              )}
              {draftId && savedAs === fingerprint && !note && <p className="text-sm text-muted-foreground">Saved in your Gmail Drafts. Not sent.</p>}

              <div className="flex flex-wrap gap-2 pt-1">
                <Button type="submit" className="min-h-11" disabled={busy || !canWrite}>
                  {busy ? "Working…" : "Review and send"}
                </Button>
                <Button type="button" variant="outline" className="min-h-11" disabled={busy || !canWrite || (!f.body.trim() && !f.subject.trim())} onClick={() => void save()}>
                  Save draft to Gmail
                </Button>
                <Button type="button" variant="ghost" className="min-h-11" asChild>
                  <a href={mailto}>Open in mail app</a>
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && !busy && setConfirm(null)}>
        <AlertDialogContent className="max-h-[92dvh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>Send this email now?</AlertDialogTitle>
            <AlertDialogDescription>It is sent from your Gmail account to exactly these people. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {confirm && (
            <div className="space-y-3 text-sm">
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                {reviewLines(confirm).map((l) => (
                  <div key={l.label} className="contents">
                    <dt className="text-muted-foreground">{l.label}</dt>
                    <dd className="break-words font-medium">{l.value}</dd>
                  </div>
                ))}
              </dl>
              <pre tabIndex={0} aria-label="Message text" className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 font-sans text-sm">
                {confirm.body}
              </pre>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep editing</AlertDialogCancel>
            <Button className="min-h-11 md:min-h-9" disabled={busy} onClick={() => void send()}>
              {busy ? "Sending…" : "Send now"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
