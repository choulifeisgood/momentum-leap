import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileUp, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { parseTags, splitSections, STARTER_TECHNIQUES, type ImportSection } from "@/lib/playbook";
import { PageContainer, PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/playbook")({
  validateSearch: (s: Record<string, unknown>): { open?: string } => (typeof s["open"] === "string" && s["open"] ? { open: s["open"] } : {}),
  head: () => ({
    meta: [
      { title: "Playbook — Alpha Momentum" },
      { name: "description", content: "Your private library of methods the coach draws on and cites." },
      { property: "og:title", content: "Playbook — Alpha Momentum" },
      { property: "og:description", content: "Your private library of methods the coach draws on and cites." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PlaybookPage,
});

type Entry = { id: string; title: string; content: string; tags: string[]; source: string | null; updated_at: string };
type Draft = { id: string | null; title: string; content: string; tags: string; source: string };
type ImportRow = ImportSection & { source: string; include: boolean };

const COLS = "id,title,content,tags,source,updated_at";
const PAGE = 100;
const MAX_FILE = 1_000_000;

function PlaybookPage() {
  const { open } = Route.useSearch();
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<Entry | null>(null);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [importTags, setImportTags] = useState("");
  const [openStarter, setOpenStarter] = useState<string | null>(null);

  const term = search.trim().replace(/[%_,()\\]/g, " ").trim();

  const entries = useQuery({
    queryKey: ["playbook", userId, term, tag, limit],
    enabled: !!userId,
    queryFn: async (): Promise<{ items: Entry[]; more: boolean }> => {
      let query = supabase.from("playbook_entries").select(COLS).order("updated_at", { ascending: false }).order("id").limit(limit + 1);
      if (term) query = query.or(`title.ilike.%${term}%,content.ilike.%${term}%`);
      if (tag) query = query.contains("tags", [tag]);
      const { data, error } = await query;
      if (error) throw error;
      const list = (data ?? []) as Entry[];
      return { items: list.slice(0, limit), more: list.length > limit };
    },
  });

  // A citation link opens the exact record it points at.
  useEffect(() => {
    if (!open) return;
    if (open.startsWith("starter-")) {
      setOpenStarter(open);
      window.setTimeout(() => document.getElementById(open)?.scrollIntoView({ block: "center" }), 100);
      return;
    }
    let cancelled = false;
    supabase
      .from("playbook_entries")
      .select(COLS)
      .eq("id", open)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        if (data) setDraft({ id: data.id, title: data.title, content: data.content, tags: (data.tags ?? []).join(", "), source: data.source ?? "" });
        else toast.message("That Playbook entry no longer exists.");
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries.data?.items ?? []) for (const t of e.tags) set.add(t);
    if (tag) set.add(tag);
    return Array.from(set).sort().slice(0, 24);
  }, [entries.data, tag]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["playbook"] });

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const row = { title: d.title.trim().slice(0, 160), content: d.content.trim(), tags: parseTags(d.tags), source: d.source.trim() || null };
      const res = d.id
        ? await supabase.from("playbook_entries").update(row).eq("id", d.id)
        : await supabase.from("playbook_entries").insert({ ...row, user_id: userId });
      if (res.error) throw res.error;
    },
    onSuccess: () => {
      setDraft(null);
      refresh();
      toast.success("Saved to your Playbook.");
    },
    onError: () => toast.error("Could not save the entry."),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("playbook_entries").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      setDeleting(null);
      refresh();
      toast.success("Entry deleted.");
    },
    onError: () => toast.error("Could not delete the entry."),
  });

  const importAll = useMutation({
    mutationFn: async (list: ImportRow[]) => {
      const tags = parseTags(importTags);
      const payload = list.map((r) => ({ user_id: userId, title: r.title.trim().slice(0, 160) || "Untitled", content: r.content, tags, source: r.source }));
      for (let i = 0; i < payload.length; i += 50) {
        const { error } = await supabase.from("playbook_entries").insert(payload.slice(i, i + 50));
        if (error) throw new Error(`Imported ${i} of ${payload.length} before an error stopped it.`);
      }
      return payload.length;
    },
    onSuccess: (n) => {
      setRows(null);
      setImportTags("");
      refresh();
      toast.success(`Imported ${n} ${n === 1 ? "entry" : "entries"}.`);
    },
    onError: (e) => {
      refresh();
      toast.error(e instanceof Error ? e.message : "Import failed.");
    },
  });

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    const out: ImportRow[] = [];
    for (const file of Array.from(files).slice(0, 10)) {
      if (!/\.(txt|md|markdown)$/i.test(file.name)) {
        toast.error(`${file.name}: only .txt and .md files can be imported.`);
        continue;
      }
      if (file.size > MAX_FILE) {
        toast.error(`${file.name} is larger than 1 MB.`);
        continue;
      }
      const text = await file.text();
      for (const s of splitSections(text, file.name)) out.push({ ...s, source: file.name, include: true });
    }
    if (fileRef.current) fileRef.current.value = "";
    if (out.length) setRows(out);
    else toast.message("No text sections were found to import.");
  }

  const selected = rows?.filter((r) => r.include) ?? [];

  return (
    <PageContainer>
      <PageHeader
        title="Playbook"
        description="Your private library of methods. The coach looks up the most relevant notes and cites the exact entry it used."
        action={
          <div className="flex gap-2">
            <input ref={fileRef} type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" multiple className="hidden" onChange={(e) => void onFiles(e.target.files)} />
            <Button variant="outline" onClick={() => fileRef.current?.click()}>
              <FileUp className="mr-1.5 h-4 w-4" /> Import files
            </Button>
            <Button onClick={() => setDraft({ id: null, title: "", content: "", tags: "", source: "" })}>
              <Plus className="mr-1.5 h-4 w-4" /> Add entry
            </Button>
          </div>
        }
      />

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setLimit(PAGE);
          }}
          placeholder="Search your Playbook"
          aria-label="Search your Playbook"
          className="h-10 pl-9"
        />
      </div>
      {allTags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {allTags.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTag(tag === t ? null : t)}
              className={cn("rounded-full border px-2.5 py-1 text-xs", tag === t ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground")}
            >
              #{t}
            </button>
          ))}
        </div>
      )}

      <section className="mt-6">
        <h2 className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">Your entries</h2>
        {entries.isPending ? (
          <p className="py-6 text-sm text-muted-foreground">Loading…</p>
        ) : entries.isError ? (
          <p className="py-6 text-sm text-muted-foreground">
            Couldn't load your Playbook.{" "}
            <button type="button" className="font-medium text-primary" onClick={() => entries.refetch()}>
              Retry
            </button>
          </p>
        ) : entries.data.items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
            {term || tag ? "Nothing matches that search." : "No entries yet. Add a method you rely on, or import your notes as .txt or .md files."}
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {entries.data.items.map((e) => (
              <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 px-4 py-3">
                <button type="button" className="min-w-0 text-left" onClick={() => setDraft({ id: e.id, title: e.title, content: e.content, tags: e.tags.join(", "), source: e.source ?? "" })}>
                  <p className="truncate text-sm font-medium">{e.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{e.content}</p>
                  <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                    {e.tags.map((t) => (
                      <span key={t}>#{t}</span>
                    ))}
                    {e.source && <span>Source: {e.source}</span>}
                  </p>
                </button>
                <div className="flex shrink-0 items-start gap-0.5">
                  <Button variant="ghost" size="icon" aria-label={`Edit ${e.title}`} onClick={() => setDraft({ id: e.id, title: e.title, content: e.content, tags: e.tags.join(", "), source: e.source ?? "" })}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Delete ${e.title}`} onClick={() => setDeleting(e)}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {entries.data?.more && (
          <Button variant="ghost" className="mt-2" onClick={() => setLimit((l) => l + PAGE)}>
            Show more
          </Button>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Starter techniques</h2>
        <p className="mb-2 mt-1 text-sm text-muted-foreground">Built-in, general methods to get you going. They are not your writing; save a copy to edit one into your own words.</p>
        <ul className="divide-y divide-border rounded-xl border border-border">
          {STARTER_TECHNIQUES.map((s) => {
            const isOpen = openStarter === s.id;
            return (
              <li key={s.id} id={s.id} className="px-4 py-3">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <button type="button" className="min-w-0 text-left" aria-expanded={isOpen} onClick={() => setOpenStarter(isOpen ? null : s.id)}>
                    <span className="text-sm font-medium">{s.title}</span>
                    <span className="ml-2 rounded border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">Starter</span>
                  </button>
                  <Button variant="ghost" size="sm" onClick={() => setDraft({ id: null, title: s.title, content: s.content, tags: s.tags.slice(0, 4).join(", "), source: "Adapted from a starter technique" })}>
                    Save a copy
                  </Button>
                </div>
                {isOpen && <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{s.content}</p>}
              </li>
            );
          })}
        </ul>
      </section>

      <Dialog open={!!draft} onOpenChange={(v) => !v && setDraft(null)}>
        <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit entry" : "New entry"}</DialogTitle>
            <DialogDescription>Private to your account. The coach reads it as reference material only.</DialogDescription>
          </DialogHeader>
          {draft && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (draft.title.trim() && draft.content.trim()) save.mutate(draft);
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="pb-title">Title</Label>
                <Input id="pb-title" value={draft.title} maxLength={160} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="e.g., The two-minute reset" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pb-content">Method</Label>
                <Textarea id="pb-content" rows={9} value={draft.content} maxLength={8000} onChange={(e) => setDraft({ ...draft, content: e.target.value })} placeholder="What it is, when to use it, and a concrete example." />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="pb-tags">Tags</Label>
                  <Input id="pb-tags" value={draft.tags} onChange={(e) => setDraft({ ...draft, tags: e.target.value })} placeholder="focus, sales, stuck" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pb-source">Source</Label>
                  <Input id="pb-source" value={draft.source} maxLength={200} onChange={(e) => setDraft({ ...draft, source: e.target.value })} placeholder="Where it comes from (optional)" />
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={!draft.title.trim() || !draft.content.trim() || save.isPending}>
                  {save.isPending ? "Saving…" : "Save entry"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!rows} onOpenChange={(v) => !v && !importAll.isPending && setRows(null)}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Review import</DialogTitle>
            <DialogDescription>
              {rows?.length ?? 0} section(s) found. Untick anything you don't want and fix titles before importing. Nothing is saved yet.
            </DialogDescription>
          </DialogHeader>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {(rows ?? []).map((r, i) => (
              <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 px-3 py-2.5">
                <Checkbox
                  className="mt-2"
                  checked={r.include}
                  aria-label={`Include ${r.title}`}
                  onCheckedChange={(v) => setRows((prev) => (prev ?? []).map((x, j) => (j === i ? { ...x, include: v === true } : x)))}
                />
                <div className="min-w-0">
                  <Input
                    value={r.title}
                    aria-label="Section title"
                    className="h-8"
                    onChange={(e) => setRows((prev) => (prev ?? []).map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
                  />
                  <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-xs text-muted-foreground">{r.content}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Source: {r.source} · {r.content.length.toLocaleString()} characters
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <div className="space-y-1.5">
            <Label htmlFor="pb-import-tags">Tags for all imported entries (optional)</Label>
            <Input id="pb-import-tags" value={importTags} onChange={(e) => setImportTags(e.target.value)} placeholder="psychology, sales" />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRows(null)} disabled={importAll.isPending}>
              Cancel
            </Button>
            <Button disabled={selected.length === 0 || importAll.isPending} onClick={() => importAll.mutate(selected)}>
              {importAll.isPending ? "Importing…" : `Import ${selected.length} ${selected.length === 1 ? "entry" : "entries"}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(v) => !v && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
            <AlertDialogDescription>“{deleting?.title}” will be permanently removed from your Playbook. Past replies that cited it keep their text but the link will no longer open.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (deleting) remove.mutate(deleting.id);
              }}
            >
              {remove.isPending ? "Deleting…" : "Delete entry"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageContainer>
  );
}
