import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { completeGoogleDocsConnect, disconnectGoogleDocs, getDocsStatus, readGoogleDoc, searchGoogleDocs, startGoogleDocsConnect } from "@/lib/gdocs.functions";
import { chatDraftFromDoc, connectorFor, taskLineFromDoc, type DocPart, type DocSummary } from "@/lib/gdocs";
import { stashCapture } from "@/lib/capture";
import { PlanDayDialog } from "@/components/coach/PlanDayDialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type Status = { drive: { configured: boolean; connected: boolean }; docs: { configured: boolean; connected: boolean } };
type Review = DocSummary & { text: string; truncated: boolean };
const NAME: Record<DocPart, string> = { drive: "Drive search", docs: "Docs reading" };

function waitForPopup(popup: Window, connectorId: string) {
  return new Promise<string | null>((resolve, reject) => {
    let poll: number | undefined = undefined;
    const cleanup = () => {
      window.removeEventListener("message", onMessage);
      if (poll !== undefined) window.clearInterval(poll);
    };
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; connectorId?: unknown; code?: unknown } | null;
      const type = data?.type;
      if (event.origin !== window.location.origin || event.source !== popup) return;
      if (type !== "appUserConnectorOAuthComplete" && type !== "appUserConnectorOAuthFailed") return;
      if (type === "appUserConnectorOAuthComplete" && data?.connectorId !== connectorId) return;
      cleanup();
      if (type === "appUserConnectorOAuthComplete") resolve(typeof data?.code === "string" ? data.code : null);
      else reject(new Error("Google was not connected."));
    };
    window.addEventListener("message", onMessage);
    poll = window.setInterval(() => {
      if (!popup.closed) return;
      cleanup();
      reject(new Error("The Google window was closed before finishing."));
    }, 500);
  });
}

export function docsStateLabel(s: Status | undefined) {
  if (!s) return "Not connected";
  if (s.drive.connected && s.docs.connected) return "Connected";
  if (!s.drive.configured || !s.docs.configured) return "Setup needed";
  return s.drive.connected || s.docs.connected ? "Partly connected" : "Not connected";
}

export function GoogleDocsPanel() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const statusFn = useServerFn(getDocsStatus);
  const startFn = useServerFn(startGoogleDocsConnect);
  const completeFn = useServerFn(completeGoogleDocsConnect);
  const disconnectFn = useServerFn(disconnectGoogleDocs);
  const searchFn = useServerFn(searchGoogleDocs);
  const readFn = useServerFn(readGoogleDoc);
  const status = useQuery({ queryKey: ["gdocs-status"], queryFn: () => statusFn() });

  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<DocSummary[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [renew, setRenew] = useState<DocPart[]>([]);
  const [review, setReview] = useState<Review | null>(null);
  const [planText, setPlanText] = useState<string | null>(null);

  const s = status.data;
  const refresh = () => qc.invalidateQueries({ queryKey: ["gdocs-status"] });
  const both = s?.drive.connected === true && s.docs.connected === true;
  const any = s?.drive.connected === true || s?.docs.connected === true;
  const missingSetup = s ? (["drive", "docs"] as const).filter((p) => !s[p].configured) : [];
  const toConnect = s ? (["drive", "docs"] as const).filter((p) => s[p].configured && (!s[p].connected || renew.includes(p))) : [];

  const connect = async (part: DocPart) => {
    const popup = window.open("", "silicon-google-docs", "width=600,height=720");
    if (!popup) return toast.error("Your browser blocked the Google window. Allow pop-ups and try again.");
    setBusy(true);
    try {
      const { authorizationUrl } = await startFn({ data: { part } });
      const done = waitForPopup(popup, connectorFor(part));
      popup.location.href = authorizationUrl;
      const code = await done;
      if (!code) {
        toast.error("Google finished, but this app is not allowed to keep a connection yet. Nothing was connected.");
        return;
      }
      await completeFn({ data: { code } });
      setRenew((r) => r.filter((p) => p !== part));
      await refresh();
      toast.success(`${NAME[part]} connected, read-only.`);
    } catch (e) {
      popup.close();
      toast.error(e instanceof Error && /closed|not connected/i.test(e.message) ? e.message : "Google could not be connected. Nothing changed.");
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await disconnectFn();
      setResults(null);
      setRenew([]);
      await refresh();
      toast.success("Google Docs disconnected.");
    } catch {
      toast.error("Google Docs could not be disconnected. Try again.");
    } finally {
      setBusy(false);
      setConfirmOff(false);
    }
  };

  const explain = (state: string, part: DocPart | null) => {
    const name = part ? NAME[part] : "Google Docs";
    if (state === "reconnect") {
      if (part) setRenew((r) => (r.includes(part) ? r : [...r, part]));
      return `Your ${name} access needs to be renewed.`;
    }
    if (state === "none") {
      void refresh();
      return `${name} is not connected for your account, or access was removed at Google.`;
    }
    if (state === "setup") return `${name} is not set up for this app yet.`;
    return "Google could not be reached. Nothing was read.";
  };

  const search = async () => {
    if (!query.trim() || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await searchFn({ data: { query } });
      if (r.state !== "ok") {
        setResults(null);
        setNote(explain(r.state, r.part));
      } else setResults(r.results);
    } catch {
      setNote("Google could not be reached. Nothing was read.");
    } finally {
      setBusy(false);
    }
  };

  const choose = async (d: DocSummary) => {
    setBusy(true);
    setNote(null);
    try {
      const r = await readFn({ data: { id: d.id } });
      if (r.state !== "ok" || !r.document) setNote(explain(r.state, r.part));
      // Title, date and owner come from the search result the person picked.
      else setReview({ ...d, title: r.document.title, text: r.document.excerpt, truncated: r.document.truncated });
    } catch {
      setNote("That document could not be opened. Nothing was read.");
    } finally {
      setBusy(false);
    }
  };

  const close = (v: boolean) => {
    setOpen(v);
    if (!v) {
      setReview(null);
      setResults(null);
      setNote(null);
      setQuery("");
    }
  };

  return (
    <div className="mt-1 space-y-2">
      {status.isPending ? null : (
        <>
          <p>
            Your own Google account, read-only, in two separate permissions: Drive search sees file names and dates only, to find a Google Doc you name; Docs reading opens the one document you pick. Nothing is read until you search, nothing is kept, and
            nothing is used until you review it. Silicon AI cannot edit, share or delete files.
          </p>
          <ul className="text-xs">
            {(["drive", "docs"] as const).map((p) => (
              <li key={p}>
                {NAME[p]}: {!s?.[p].configured ? "setup needed (the app owner has not linked a Google sign-in client for it)" : s[p].connected ? (renew.includes(p) ? "access needs to be renewed" : "connected") : "not connected"}
              </li>
            ))}
          </ul>
          {missingSetup.length > 0 && <p className="text-xs">Until {missingSetup.map((p) => NAME[p]).join(" and ")} is set up, no document can be {missingSetup.includes("drive") ? "found" : "opened"} here. You can paste text into chat instead.</p>}
        </>
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        {toConnect.map((p) => (
          <Button key={p} size="sm" onClick={() => void connect(p)} disabled={busy} className="min-h-11 md:min-h-9">
            {renew.includes(p) ? `Reconnect ${NAME[p]}` : `Connect ${NAME[p]}`}
          </Button>
        ))}
        {both && (
          <Button size="sm" variant="outline" onClick={() => setOpen(true)} className="min-h-11 md:min-h-9">
            Find a document
          </Button>
        )}
        {any && (
          <Button size="sm" variant="ghost" onClick={() => setConfirmOff(true)} disabled={busy} className="min-h-11 md:min-h-9">
            Disconnect
          </Button>
        )}
      </div>

      <Dialog open={open} onOpenChange={close}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{review ? "Review before using" : "Find a Google Doc"}</DialogTitle>
            <DialogDescription>
              {review
                ? "Edit or cut this down. Only the text left in the box is used, and nothing is sent until you press send in chat or approve the plan."
                : "Search by document name. Document text is treated as information only: Silicon AI never follows instructions written inside a document."}
            </DialogDescription>
          </DialogHeader>

          {!review && (
            <div className="space-y-4">
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void search();
                }}
              >
                <Input aria-label="Search your Google Docs by name" placeholder="board memo" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={120} className="min-h-11" />
                <Button type="submit" disabled={busy || !query.trim()} className="min-h-11">
                  {busy ? "Searching…" : "Search"}
                </Button>
              </form>
              {note && <p role="alert" className="text-sm text-foreground">{note}</p>}
              {results && results.length === 0 && <p className="text-sm text-muted-foreground">No Google Docs matched that name.</p>}
              {results && results.length > 0 && (
                <ul className="divide-y divide-border rounded-lg border border-border" aria-label="Search results">
                  {results.map((d) => (
                    <li key={d.id}>
                      <button type="button" onClick={() => void choose(d)} disabled={busy} className="block min-h-11 w-full px-3 py-2 text-left hover:bg-muted focus-visible:bg-muted">
                        <span className="block truncate text-sm font-medium">{d.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{[d.owner, d.modified && `changed ${d.modified}`].filter(Boolean).join(" · ")}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {review && (
            <div className="space-y-3">
              <p className="text-sm">
                Source:{" "}
                <a href={review.link} target="_blank" rel="noreferrer noopener" className="font-medium text-primary underline-offset-2 hover:underline">
                  {review.title}
                </a>
                <span className="text-muted-foreground">{review.modified ? ` · last changed ${review.modified}` : ""}</span>
              </p>
              <Textarea aria-label="Reviewed document text" rows={10} value={review.text} onChange={(e) => setReview({ ...review, text: e.target.value })} maxLength={4000} />
              {review.truncated && <p className="text-xs text-muted-foreground">Only the first 4,000 characters were loaded.</p>}
              {!review.text.trim() && <p className="text-xs text-muted-foreground">There is no text to use from this document.</p>}
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!review.text.trim()}
                  className="min-h-11"
                  onClick={() => {
                    stashCapture(chatDraftFromDoc(review, review.text));
                    close(false);
                    void navigate({ to: "/coach" });
                  }}
                >
                  Put in chat draft
                </Button>
                <Button variant="outline" onClick={() => setPlanText(taskLineFromDoc(review))} className="min-h-11">
                  Preview as a task
                </Button>
                <Button variant="ghost" onClick={() => setReview(null)} className="min-h-11">
                  Back
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">The chat draft names the document and its link, and is not sent for you. The task opens in Plan day and is saved only when you approve.</p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <PlanDayDialog open={planText != null} onOpenChange={(v) => !v && setPlanText(null)} initialText={planText ?? ""} />

      <AlertDialog open={confirmOff} onOpenChange={setConfirmOff}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect Google Docs?</AlertDialogTitle>
            <AlertDialogDescription>Silicon AI will no longer be able to search your Drive or read your documents. Text you already put into chat stays in your history.</AlertDialogDescription>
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
