import { useAuth } from "@/lib/auth";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  clearPersonalContext,
  getContextSettings,
  listContextImports,
  listGmailLabels,
  readContextImport,
  removeContextImport,
  saveContextImports,
  saveContextSettings,
} from "@/lib/context.functions";
import { searchGoogleDocs } from "@/lib/gdocs.functions";
import { LIMITS, SOURCE_INFO, SOURCE_KEYS, type ContextSettings, type SourceKey } from "@/lib/context";
import {
  IMPORT_NAME,
  MAX_FILE_BYTES,
  MAX_PER_SAVE,
  parseExport,
  searchParsed,
  type ImportSource,
  type Parsed,
} from "@/lib/contextImport";
import { checkedLabel } from "@/components/context/BriefDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

const KIND: Record<"ongoing" | "own" | "imported", string> = {
  ongoing: "Ongoing read access: read again each time a brief is built, not copied into Silicon AI.",
  own: "Already in your Silicon AI account.",
  imported: "One-time import: only what you saved below, until you remove it.",
};
const DAYS = [1, 3, 7, 14, 30];
type Doc = { id: string; title: string };

/** Which of a person's own sources a brief may read, and the reviewed imports they chose to keep. */
export function ContextPanel() {
  const { user: viewer } = useAuth();
  const qc = useQueryClient();
  const getFn = useServerFn(getContextSettings);
  const saveFn = useServerFn(saveContextSettings);
  const labelsFn = useServerFn(listGmailLabels);
  const docsFn = useServerFn(searchGoogleDocs);
  const clearFn = useServerFn(clearPersonalContext);
  const settings = useQuery({
    queryKey: ["context-settings", viewer?.id],
    queryFn: () => getFn() as Promise<ContextSettings>,
  });
  const s = settings.data;
  const labels = useQuery({
    queryKey: ["gmail-labels", viewer?.id],
    queryFn: () => labelsFn(),
    enabled: s?.sources.gmail === true,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const [docQuery, setDocQuery] = useState("");
  const [docResults, setDocResults] = useState<Doc[] | null>(null);
  const [docNote, setDocNote] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const save = async (next: ContextSettings) => {
    const before = s;
    qc.setQueryData(["context-settings", viewer?.id], next);
    try {
      const saved = await saveFn({
        data: {
          sources: next.sources,
          gmailLabels: next.gmailLabels,
          gmailDays: next.gmailDays,
          docs: next.docs,
          autoRefresh: next.autoRefresh,
        },
      });
      qc.setQueryData(["context-settings", viewer?.id], saved);
      void qc.invalidateQueries({ queryKey: ["brief"] });
    } catch {
      qc.setQueryData(["context-settings", viewer?.id], before);
      toast.error("That choice wasn't saved. Try again.");
    }
  };
  const findDocs = async () => {
    setDocNote(null);
    setDocResults(null);
    try {
      const r = await docsFn({ data: { query: docQuery } });
      if (r.state !== "ok")
        setDocNote(
          r.state === "reconnect"
            ? "Google Docs access needs renewing. Reconnect it below."
            : r.state === "error"
              ? "Google Drive couldn't be reached. Try again."
              : "Connect Google Docs below first, then search here.",
        );
      else setDocResults(r.results.map((d) => ({ id: d.id, title: d.title })));
    } catch {
      setDocNote("The search didn't finish. Try again.");
    }
  };
  const clearAll = async () => {
    try {
      await clearFn({ data: { what: "all", confirmed: true } });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["context-settings", viewer?.id] }),
        qc.invalidateQueries({ queryKey: ["context-imports"] }),
        qc.invalidateQueries({ queryKey: ["brief"] }),
      ]);
      toast.success("Choices reset and imports removed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Nothing was cleared. Try again.");
    }
  };

  return (
    <section id="context" aria-labelledby="context-title" className="scroll-mt-20">
      <h2 id="context-title" className="text-lg font-semibold">
        What your brief may read
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Everything is off until you switch it on. A brief is built only when you press Brief me in chat
        {s?.autoRefresh ? ", or when you open chat" : ""}. Silicon AI does not scan your accounts in the background, and
        building a brief does not store it or send it to Gemini. You can separately choose to include summaries in chat
        with Gemini.
      </p>
      {settings.isPending ? (
        <div
          className="mt-4 h-40 animate-pulse rounded bg-muted motion-reduce:animate-none"
          role="status"
          aria-label="Loading your choices"
        />
      ) : settings.isError || !s ? (
        <p className="mt-4 text-sm">
          Your choices couldn't be loaded.{" "}
          <button
            type="button"
            className="min-h-11 font-medium text-primary md:min-h-0"
            onClick={() => void settings.refetch()}
          >
            Try again
          </button>
        </p>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {SOURCE_KEYS.map((k: SourceKey) => (
              <li key={k} className="py-3">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
                  <label htmlFor={`src-${k}`} className="min-w-0">
                    <span className="block text-sm font-medium">{SOURCE_INFO[k].name}</span>
                    <span id={`src-${k}-about`} className="block text-sm text-muted-foreground">
                      {SOURCE_INFO[k].reads}
                    </span>
                    <span className="block text-xs text-muted-foreground">{KIND[SOURCE_INFO[k].kind]}</span>
                  </label>
                  <span className="grid min-h-11 place-items-center">
                    <Switch
                      id={`src-${k}`}
                      aria-label={SOURCE_INFO[k].name}
                      aria-describedby={`src-${k}-about`}
                      checked={s.sources[k]}
                      onCheckedChange={(v) => void save({ ...s, sources: { ...s.sources, [k]: v } })}
                    />
                  </span>
                </div>
                {k === "gmail" && s.sources.gmail ? (
                  <div className="mt-3 space-y-3 text-sm">
                    <label className="flex flex-wrap items-center gap-2">
                      Look back
                      <select
                        className="h-11 rounded-md border border-input bg-background px-2 md:h-9"
                        value={s.gmailDays}
                        onChange={(e) => void save({ ...s, gmailDays: Number(e.target.value) })}
                      >
                        {DAYS.map((d) => (
                          <option key={d} value={d}>
                            {d === 1 ? "1 day" : `${d} days`}
                          </option>
                        ))}
                      </select>
                    </label>
                    {labels.isPending ? (
                      <p className="text-muted-foreground">Loading your labels…</p>
                    ) : labels.data?.state === "ok" ? (
                      <fieldset>
                        <legend className="text-muted-foreground">
                          Labels to look in (up to {LIMITS.labels}; Inbox if none is ticked)
                        </legend>
                        <div className="mt-1 flex max-h-44 flex-wrap gap-x-4 overflow-y-auto">
                          {labels.data.labels.map((l) => {
                            const on = s.gmailLabels.includes(l.id);
                            return (
                              <label key={l.id} className="flex min-h-11 items-center gap-2 md:min-h-8">
                                <Checkbox
                                  checked={on}
                                  disabled={!on && s.gmailLabels.length >= LIMITS.labels}
                                  onCheckedChange={(v) =>
                                    void save({
                                      ...s,
                                      gmailLabels:
                                        v === true ? [...s.gmailLabels, l.id] : s.gmailLabels.filter((x) => x !== l.id),
                                    })
                                  }
                                />
                                <span className="[overflow-wrap:anywhere]">{l.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>
                    ) : (
                      <p className="text-muted-foreground">
                        {labels.data?.state === "reconnect"
                          ? "Gmail reading isn't allowed on your connection yet. Allow it under Gmail below."
                          : labels.isError || labels.data?.state === "error"
                            ? "Gmail couldn't be reached to list your labels."
                            : "Gmail isn't connected. Connect it under Gmail below; until then this source is skipped."}
                      </p>
                    )}
                  </div>
                ) : null}
                {k === "docs" && s.sources.docs ? (
                  <div className="mt-3 space-y-2 text-sm">
                    {s.docs.length ? (
                      <ul className="space-y-1">
                        {s.docs.map((d) => (
                          <li key={d.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                            <span className="truncate">{d.title}</span>
                            <button
                              type="button"
                              className="min-h-11 font-medium text-primary md:min-h-0"
                              onClick={() => void save({ ...s, docs: s.docs.filter((x) => x.id !== d.id) })}
                            >
                              Remove
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-muted-foreground">No documents chosen yet. Find one by name.</p>
                    )}
                    {s.docs.length < LIMITS.docs ? (
                      <form
                        className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void findDocs();
                        }}
                      >
                        <Input
                          aria-label="Document name"
                          placeholder="Document name"
                          value={docQuery}
                          onChange={(e) => setDocQuery(e.target.value)}
                          maxLength={120}
                        />
                        <Button type="submit" variant="outline" disabled={!docQuery.trim()}>
                          Find
                        </Button>
                      </form>
                    ) : null}
                    {docNote ? <p className="text-muted-foreground">{docNote}</p> : null}
                    {docResults ? (
                      docResults.length ? (
                        <ul className="space-y-1">
                          {docResults
                            .filter((d) => !s.docs.some((x) => x.id === d.id))
                            .map((d) => (
                              <li key={d.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                                <span className="truncate">{d.title}</span>
                                <button
                                  type="button"
                                  className="min-h-11 font-medium text-primary md:min-h-0"
                                  disabled={s.docs.length >= LIMITS.docs}
                                  onClick={() => void save({ ...s, docs: [...s.docs, d] })}
                                >
                                  Add to brief
                                </button>
                              </li>
                            ))}
                        </ul>
                      ) : (
                        <p className="text-muted-foreground">No document with that name.</p>
                      )
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
            <li className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 py-3">
              <label htmlFor="auto-refresh" className="min-w-0">
                <span className="block text-sm font-medium">Refresh when I open chat</span>
                <span className="block text-sm text-muted-foreground">
                  Builds the brief once each time you open chat, while the app is open. Off means it is built only when
                  you press Brief me.
                </span>
              </label>
              <span className="grid min-h-11 place-items-center">
                <Switch
                  id="auto-refresh"
                  aria-label="Refresh when I open chat"
                  checked={s.autoRefresh}
                  onCheckedChange={(v) => void save({ ...s, autoRefresh: v })}
                />
              </span>
            </li>
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">
            {checkedLabel(s.lastCheckedAt)}. Limits per brief: {LIMITS.mail} messages, {LIMITS.docs} documents, events
            until the end of tomorrow, {LIMITS.sourceTimeoutMs / 1000} seconds per source. To revoke Google access
            itself, disconnect that account below.
          </p>
        </>
      )}

      <ImportPanel />

      <div className="mt-6">
        <Button variant="outline" onClick={() => setConfirmClear(true)}>
          Reset choices and remove all imports
        </Button>
      </div>
      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset choices and remove all imports?</AlertDialogTitle>
            <AlertDialogDescription>
              Every source is switched off, your chosen labels and documents are forgotten, and every imported
              conversation is deleted. Your Google connections, chats, goals and tasks are not touched. This can't be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep everything</AlertDialogCancel>
            <AlertDialogAction onClick={() => void clearAll()}>Reset and remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

const SHOWN = 100;

function ImportPanel() {
  const qc = useQueryClient();
  const listFn = useServerFn(listContextImports);
  const readFn = useServerFn(readContextImport);
  const saveFn = useServerFn(saveContextImports);
  const removeFn = useServerFn(removeContextImport);
  const clearFn = useServerFn(clearPersonalContext);
  const fileRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<Parsed[]>([]);
  const [source, setSource] = useState<ImportSource | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [filter, setFilter] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<{ title: string; body: string; truncated?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedQ, setSavedQ] = useState("");
  const [pages, setPages] = useState(1);
  const [confirmClear, setConfirmClear] = useState(false);
  const saved = useQuery({
    queryKey: ["context-imports", savedQ, pages],
    queryFn: async () => {
      const out: Awaited<ReturnType<typeof listFn>>["items"] = [];
      let total = 0;
      let more = true;
      for (let p = 0; p < pages && more; p++) {
        const r = await listFn({ data: { q: savedQ, offset: out.length } });
        out.push(...r.items);
        total = r.total;
        more = r.more && r.items.length > 0;
      }
      return { items: out, total, more };
    },
  });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setNote(null);
    setParsed([]);
    setPicked(new Set());
    setSource(null);
    if (file.size > MAX_FILE_BYTES) {
      setNote(
        `That file is ${Math.round(file.size / 1024 / 1024)} MB. The largest this page can read is ${MAX_FILE_BYTES / 1024 / 1024} MB. Export a shorter period, or a single chat.`,
      );
      return;
    }
    setReading(true);
    try {
      const text = await file.text();
      // Let the "Reading…" line paint before a large file is parsed.
      await new Promise((r) => setTimeout(r, 30));
      const r = parseExport(file.name, text);
      setSource(r.source);
      setParsed(r.conversations);
      setNote(
        r.problem ??
          `${r.conversations.length} ${r.conversations.length === 1 ? "conversation" : "conversations"} read from your ${r.source ? IMPORT_NAME[r.source] : ""} file on this device${r.skipped > 0 ? `; ${r.skipped} empty or beyond the list limit were left out` : ""}. Nothing has been uploaded.`,
      );
    } catch {
      setNote("The file couldn't be read. It may be too large for this browser's memory. Nothing was uploaded.");
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const matches = searchParsed(parsed, filter);
  const toggle = (key: string, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (on && next.size < MAX_PER_SAVE) next.add(key);
      else next.delete(key);
      return next;
    });
  const saveSelected = async () => {
    const items = parsed.filter((c) => picked.has(c.key));
    if (!items.length || saving) return;
    setSaving(true);
    try {
      const r = await saveFn({
        data: {
          confirmed: true,
          items: items.map((c) => ({
            source: c.source,
            key: c.key,
            title: c.title,
            occurredAt: c.occurredAt,
            messageCount: c.messageCount,
            body: c.body,
          })),
        },
      });
      setParsed((prev) => prev.filter((c) => !picked.has(c.key)));
      setPicked(new Set());
      await qc.invalidateQueries({ queryKey: ["context-imports"] });
      toast.success(`${r.saved} ${r.saved === 1 ? "conversation" : "conversations"} saved to your account`);
    } catch (e) {
      toast.error(
        e instanceof Error && e.message.length < 160 ? e.message : "Nothing was saved. Your selection is still here.",
      );
    } finally {
      setSaving(false);
    }
  };
  const remove = async (id: string) => {
    try {
      await removeFn({ data: { id } });
      await qc.invalidateQueries({ queryKey: ["context-imports"] });
      void qc.invalidateQueries({ queryKey: ["brief"] });
      toast.success("Import removed");
    } catch {
      toast.error("That import wasn't removed. Try again.");
    }
  };
  const open = async (id: string) => {
    try {
      const r = await readFn({ data: { id } });
      if (r) setPreview(r);
      else toast.error("That import is no longer there.");
    } catch {
      toast.error("That import couldn't be opened.");
    }
  };

  return (
    <div className="mt-8">
      <h3 className="text-base font-semibold">Import past conversations (one-time)</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Choose a ChatGPT or Claude export (conversations.json), a WhatsApp chat export (.txt) or a Messenger message
        file (.json). The file is read on this device. You pick which conversations to keep; only those are saved to
        your account, and only when you press Save. This is a one-time copy, not a connection: nothing syncs afterwards.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <input
          ref={fileRef}
          id="context-file"
          type="file"
          accept=".json,.txt,application/json,text/plain"
          className="sr-only"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <Button asChild variant="outline">
          <label htmlFor="context-file" className="cursor-pointer">
            {reading ? "Reading…" : "Choose a file"}
          </label>
        </Button>
        {parsed.length ? (
          <Button
            variant="ghost"
            onClick={() => {
              setParsed([]);
              setPicked(new Set());
              setNote(null);
              setFilter("");
            }}
          >
            Discard this file
          </Button>
        ) : null}
      </div>
      <p className="mt-2 text-sm text-muted-foreground" role="status" aria-live="polite">
        {note}
      </p>

      {parsed.length ? (
        <div className="mt-3 rounded-lg border border-border p-3">
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <Input
              aria-label="Search this file"
              placeholder={`Search ${parsed.length} ${source ? IMPORT_NAME[source] : ""} conversations`}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <Button disabled={!picked.size || saving} onClick={() => void saveSelected()}>
              {saving ? "Saving…" : `Save ${picked.size} selected`}
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {matches.length > SHOWN
              ? `Showing ${SHOWN} of ${matches.length}. Search to narrow the list.`
              : `${matches.length} shown.`}{" "}
            Up to {MAX_PER_SAVE} can be saved at a time; long conversations are cut to the first 20,000 characters.
          </p>
          <ul className="mt-2 max-h-96 divide-y divide-border overflow-y-auto">
            {matches.slice(0, SHOWN).map((c) => (
              <li key={c.key} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 py-2">
                <span className="grid min-h-11 place-items-center">
                  <Checkbox
                    aria-label={`Select ${c.title}`}
                    checked={picked.has(c.key)}
                    disabled={!picked.has(c.key) && picked.size >= MAX_PER_SAVE}
                    onCheckedChange={(v) => toggle(c.key, v === true)}
                  />
                </span>
                <div className="min-w-0 text-sm">
                  <p className="truncate font-medium">{c.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {c.occurredAt
                      ? new Date(c.occurredAt).toLocaleDateString(undefined, {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })
                      : "No date"}{" "}
                    · {c.messageCount} messages{c.truncated ? " · will be cut" : ""}
                  </p>
                  <p className="line-clamp-2 text-muted-foreground [overflow-wrap:anywhere]">{c.body.slice(0, 200)}</p>
                  <div className="flex gap-4">
                    <button
                      type="button"
                      className="min-h-11 font-medium text-primary md:min-h-0"
                      onClick={() => setPreview({ title: c.title, body: c.body, truncated: c.truncated })}
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      className="min-h-11 font-medium text-primary md:min-h-0"
                      onClick={() => {
                        setParsed((prev) => prev.filter((x) => x.key !== c.key));
                        toggle(c.key, false);
                      }}
                    >
                      Remove from list
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <h4 className="mt-6 text-sm font-semibold">Saved imports{saved.data ? ` (${saved.data.total})` : ""}</h4>
      <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <Input
          aria-label="Search saved imports"
          placeholder="Search saved imports"
          value={savedQ}
          onChange={(e) => {
            setSavedQ(e.target.value);
            setPages(1);
          }}
          maxLength={60}
        />
        {saved.data?.total ? (
          <Button variant="outline" onClick={() => setConfirmClear(true)}>
            Remove all imports
          </Button>
        ) : null}
      </div>
      {saved.isPending ? (
        <div
          className="mt-2 h-16 animate-pulse rounded bg-muted motion-reduce:animate-none"
          role="status"
          aria-label="Loading saved imports"
        />
      ) : saved.isError ? (
        <p className="mt-2 text-sm">
          Your saved imports couldn't be loaded.{" "}
          <button
            type="button"
            className="min-h-11 font-medium text-primary md:min-h-0"
            onClick={() => void saved.refetch()}
          >
            Try again
          </button>
        </p>
      ) : !saved.data.items.length ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {savedQ
            ? "No saved import matches that search."
            : "Nothing imported yet. Conversations you save will be listed here, and only you can see them."}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-border border-y border-border">
          {saved.data.items.map((r) => (
            <li key={r.id} className="py-2 text-sm">
              <p className="truncate font-medium">{r.title}</p>
              <p className="text-xs text-muted-foreground">
                {IMPORT_NAME[r.source as ImportSource] ?? r.source} ·{" "}
                {r.occurredAt
                  ? new Date(r.occurredAt).toLocaleDateString(undefined, {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })
                  : "No date"}{" "}
                · {r.messageCount} messages · saved {new Date(r.savedAt).toLocaleDateString()}
              </p>
              <p className="line-clamp-2 text-muted-foreground [overflow-wrap:anywhere]">{r.preview}</p>
              <div className="flex gap-4">
                <button
                  type="button"
                  className="min-h-11 font-medium text-primary md:min-h-0"
                  onClick={() => void open(r.id)}
                >
                  Open
                </button>
                <button
                  type="button"
                  className="min-h-11 font-medium text-primary md:min-h-0"
                  onClick={() => void remove(r.id)}
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {saved.data?.more ? (
        <Button variant="ghost" className="mt-2" onClick={() => setPages((p) => p + 1)}>
          Show more
        </Button>
      ) : null}

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="[overflow-wrap:anywhere]">{preview?.title}</DialogTitle>
            <DialogDescription>
              {preview?.truncated
                ? "Long conversation: only this first part would be saved."
                : "Exactly the text that is, or would be, saved."}
            </DialogDescription>
          </DialogHeader>
          <pre className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{preview?.body}</pre>
        </DialogContent>
      </Dialog>
      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove all imported conversations?</AlertDialogTitle>
            <AlertDialogDescription>
              Every conversation you imported is deleted from your account. Your source choices stay as they are. This
              can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep them</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                void clearFn({ data: { what: "imports", confirmed: true } })
                  .then(() => qc.invalidateQueries({ queryKey: ["context-imports"] }))
                  .then(() => toast.success("All imports removed"))
                  .catch(() => toast.error("Nothing was removed. Try again."))
              }
            >
              Remove all
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
