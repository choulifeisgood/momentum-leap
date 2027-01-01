import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  activateRelease,
  deleteCase,
  deleteLesson,
  evaluateStudio,
  exportStudio,
  getStudio,
  importLessons,
  practiceStudio,
  releaseStudio,
  saveCases,
  saveLesson,
  type PracticeResult,
  type StudioEvaluation,
  type StudioLesson,
} from "@/lib/studio.functions";
import { parseTags, splitSections, type ImportSection } from "@/lib/playbook";
import { PageContainer, PageHeader } from "@/components/AppShell";
import { TeachWorkspace } from "@/components/studio/TeachWorkspace";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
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

export const Route = createFileRoute("/_authenticated/studio")({
  head: () => ({
    meta: [
      { title: "Teach Silicon AI" },
      { name: "description", content: "Founder-only area for teaching, testing and releasing Silicon AI methods." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Teach Silicon AI" },
      { property: "og:description", content: "Founder-only area for teaching, testing and releasing Silicon AI methods." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: StudioPage,
});

const DOMAINS = ["business", "sales", "productivity", "psychology"] as const;
type Domain = (typeof DOMAINS)[number];
type Draft = Omit<StudioLesson, "id" | "updated_at" | "tags"> & { id?: string; tags: string };
const BLANK: Draft = { title: "", domain: "business", principle: "", applies_when: "", abstain_when: "", action: "", why: "", ask_or_defer: "", ideal_answer: "", counterexample: "", source: "", tags: "", status: "draft" };
const FIELDS: Array<{ key: keyof Draft; label: string; hint: string; rows: number }> = [
  { key: "principle", label: "Behavioural principle", hint: "The idea in one or two sentences.", rows: 3 },
  { key: "applies_when", label: "When it applies", hint: "Situations and the words people use to describe them.", rows: 3 },
  { key: "abstain_when", label: "When to hold back", hint: "Conditions where this should not be used.", rows: 2 },
  { key: "action", label: "What Silicon should do", hint: "The concrete move to recommend.", rows: 3 },
  { key: "why", label: "Why it works", hint: "", rows: 2 },
  { key: "ask_or_defer", label: "When to ask or defer", hint: "What must be known first, or who should decide instead.", rows: 2 },
  { key: "ideal_answer", label: "Ideal answer", hint: "A specific example of the reply you want.", rows: 5 },
  { key: "counterexample", label: "Counterexample", hint: "A reply that looks right and is wrong.", rows: 3 },
];
const pct = (n: number | null) => (n == null ? "—" : `${Math.round(n * 100)}%`);

function StudioPage() {
  const qc = useQueryClient();
  const loadFn = useServerFn(getStudio);
  const studio = useQuery({ queryKey: ["studio"], queryFn: () => loadFn(), retry: false });
  const refresh = () => qc.invalidateQueries({ queryKey: ["studio"] });

  const saveFn = useServerFn(saveLesson);
  const delFn = useServerFn(deleteLesson);
  const importFn = useServerFn(importLessons);
  const casesFn = useServerFn(saveCases);
  const delCaseFn = useServerFn(deleteCase);
  const practiceFn = useServerFn(practiceStudio);
  const evalFn = useServerFn(evaluateStudio);
  const releaseFn = useServerFn(releaseStudio);
  const activateFn = useServerFn(activateRelease);
  const exportFn = useServerFn(exportStudio);

  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<StudioLesson | null>(null);
  const [sections, setSections] = useState<Array<ImportSection & { on: boolean }>>([]);
  const [importMeta, setImportMeta] = useState<{ source: string; domain: Domain }>({ source: "", domain: "business" });
  const fileRef = useRef<HTMLInputElement>(null);
  const [scenario, setScenario] = useState("");
  const [expected, setExpected] = useState("none");
  const [split, setSplit] = useState<"train" | "eval">("train");
  const [practice, setPractice] = useState("");
  const [practiceOut, setPracticeOut] = useState<PracticeResult | null>(null);
  const [evaluation, setEvaluation] = useState<StudioEvaluation | null>(null);
  const [note, setNote] = useState("");
  const [confirmRelease, setConfirmRelease] = useState(false);

  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "That didn't work. Nothing was changed.");
  const save = useMutation({
    mutationFn: (d: Draft) => saveFn({ data: { ...d, tags: parseTags(d.tags) } }),
    onSuccess: () => {
      setDraft(null);
      setEvaluation(null);
      refresh();
      toast.success("Lesson saved. It is not live until you release.");
    },
    onError: fail,
  });
  const remove = useMutation({ mutationFn: (id: string) => delFn({ data: { id } }), onSuccess: () => (setRemoving(null), setEvaluation(null), refresh()), onError: fail });
  const doImport = useMutation({
    mutationFn: () => importFn({ data: { ...importMeta, items: sections.filter((s) => s.on).map((s) => ({ title: s.title.slice(0, 160), content: s.content.slice(0, 4000) })) } }),
    onSuccess: (r) => {
      setSections([]);
      refresh();
      toast.success(`${r.added} draft lesson(s) added for review.`);
    },
    onError: fail,
  });
  const addCase = useMutation({
    mutationFn: () => casesFn({ data: { cases: [{ scenario, expectedLessonId: expected === "none" ? null : expected, split, source: "" }] } }),
    onSuccess: () => (setScenario(""), setEvaluation(null), refresh()),
    onError: fail,
  });
  const removeCase = useMutation({ mutationFn: (id: string) => delCaseFn({ data: { id } }), onSuccess: () => (setEvaluation(null), refresh()), onError: fail });
  const runPractice = useMutation({ mutationFn: () => practiceFn({ data: { text: practice } }), onSuccess: setPracticeOut, onError: fail });
  const runEval = useMutation({ mutationFn: () => evalFn(), onSuccess: setEvaluation, onError: fail });
  const release = useMutation({
    mutationFn: () => releaseFn({ data: { note } }),
    onSuccess: (r) => {
      setConfirmRelease(false);
      if (!r.ok) return void toast.error(r.message);
      setNote("");
      refresh();
      toast.success(`Release ${r.version} is now active in this environment.`);
    },
    onError: fail,
  });
  const activate = useMutation({ mutationFn: (v: { releaseId: string; on: boolean }) => activateFn({ data: v }), onSuccess: () => refresh(), onError: fail });

  if (studio.isPending) return <PageContainer><p className="text-sm text-muted-foreground">Loading…</p></PageContainer>;
  if (studio.isError || !studio.data?.editor) {
    return (
      <PageContainer>
        <PageHeader title="Teach Silicon AI" description="This area is only for the Silicon AI founder and authorised editors." />
        <p className="text-sm text-muted-foreground">
          Your account doesn't have access, and nothing here can be changed from it. Your own methods live in your{" "}
          <Link to="/playbook" className="font-medium text-primary">
            private Playbook
          </Link>
          .
        </p>
      </PageContainer>
    );
  }

  const { lessons, cases, releases, environment } = studio.data;
  const titleOf = (id: string | null) => (id ? (lessons.find((l) => l.id === id)?.title ?? "Removed lesson") : "No method — hold back");
  const active = releases.find((r) => r.is_active);
  const approved = lessons.filter((l) => l.status === "approved");

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 1_000_000) return void toast.error("That file is over 1 MB. Split it and import the parts.");
    const text = await file.text();
    setSections(splitSections(text, file.name).slice(0, 60).map((s) => ({ ...s, on: true })));
    setImportMeta((m) => ({ ...m, source: file.name }));
  };

  const download = async () => {
    try {
      const data = await exportFn();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "silicon-ai-methods.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      fail(e);
    }
  };

  return (
    <PageContainer>
      <TeachWorkspace />

      <details className="group mx-auto mt-12 w-full max-w-3xl rounded-xl border border-border">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
          <span>Advanced: structured methods, cases, unseen tests, import and releases</span>
          <span aria-hidden className="text-muted-foreground group-open:hidden">Show</span>
          <span aria-hidden className="hidden text-muted-foreground group-open:inline">Hide</span>
        </summary>
        <div className="border-t border-border p-4">
      <p className="mb-2 text-sm font-medium">
        {active ? `Method release ${active.version} is live in this environment with ${active.metrics.lessons} method(s).` : "No method release is live."}
      </p>
      <p className="mb-6 max-w-3xl text-sm text-muted-foreground">
        You are in {environment}. Releases affect only this environment; a preview release does not change the published app. Drafts stay private to editors. Customer conversations, mail and Playbooks are never copied in. Methods are picked per message and work alongside the guidance above.
      </p>

      <Tabs defaultValue="lessons">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="lessons">Lessons ({lessons.length})</TabsTrigger>
          <TabsTrigger value="cases">Cases ({cases.length})</TabsTrigger>
          <TabsTrigger value="practice">Practice</TabsTrigger>
          <TabsTrigger value="release">Test and release</TabsTrigger>
        </TabsList>

        <TabsContent value="lessons" className="space-y-5 pt-4">
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setDraft({ ...BLANK })}>New lesson</Button>
            <Button variant="outline" onClick={() => fileRef.current?.click()}>
              Import .md or .txt
            </Button>
            <input ref={fileRef} type="file" accept=".md,.txt,text/plain,text/markdown" className="hidden" onChange={(e) => (void onFile(e.target.files?.[0]), (e.target.value = ""))} />
          </div>

          {sections.length > 0 && (
            <div className="space-y-3 rounded-xl border border-border p-4">
              <p className="text-sm font-medium">Review before importing: {sections.filter((s) => s.on).length} of {sections.length} sections selected</p>
              <p className="text-xs text-muted-foreground">Imported text is stored as draft lessons. It is treated as material to review, never as instructions, and is not live until you approve and release it.</p>
              <ul className="max-h-64 divide-y divide-border overflow-y-auto">
                {sections.map((s, i) => (
                  <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 py-2">
                    <Checkbox checked={s.on} onCheckedChange={(v) => setSections((prev) => prev.map((x, j) => (j === i ? { ...x, on: v === true } : x)))} aria-label={`Import ${s.title}`} className="mt-0.5" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{s.title}</p>
                      <p className="line-clamp-2 text-xs text-muted-foreground">{s.content}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={importMeta.domain} onValueChange={(v) => setImportMeta((m) => ({ ...m, domain: v as Domain }))}>
                  <SelectTrigger className="w-40" aria-label="Domain"><SelectValue /></SelectTrigger>
                  <SelectContent>{DOMAINS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
                </Select>
                <Input value={importMeta.source} onChange={(e) => setImportMeta((m) => ({ ...m, source: e.target.value }))} placeholder="Source" aria-label="Source" className="w-56" />
                <Button disabled={doImport.isPending || !sections.some((s) => s.on)} onClick={() => doImport.mutate()}>Add as drafts</Button>
                <Button variant="ghost" onClick={() => setSections([])}>Discard</Button>
              </div>
            </div>
          )}

          {lessons.length === 0 ? (
            <p className="text-sm text-muted-foreground">No lessons yet. Write the first one: a principle, when it applies, and the answer you'd want.</p>
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {lessons.map((l) => (
                <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
                  <button type="button" className="min-w-0 text-left" onClick={() => setDraft({ ...l, tags: l.tags.join(", ") })}>
                    <p className="truncate text-sm font-medium">{l.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {l.domain} · {l.status}{l.source ? ` · ${l.source}` : ""}
                    </p>
                  </button>
                  <Button variant="ghost" size="sm" onClick={() => setRemoving(l)}>Delete</Button>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="cases" className="space-y-5 pt-4">
          <p className="max-w-3xl text-sm text-muted-foreground">
            A case is a situation in a customer's words, labelled with the method that should be used. Training cases teach the selector. Unseen test cases are never used for training — they measure it before release.
          </p>
          <div className="space-y-2 rounded-xl border border-border p-4">
            <Label htmlFor="case-text">Scenario</Label>
            <Textarea id="case-text" rows={3} value={scenario} onChange={(e) => setScenario(e.target.value)} placeholder="The lead investor wants to cut our valuation by 20% a week before close." />
            <div className="flex flex-wrap items-center gap-2">
              <Select value={expected} onValueChange={setExpected}>
                <SelectTrigger className="w-64" aria-label="Expected method"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No method — hold back</SelectItem>
                  {lessons.filter((l) => l.status !== "archived").map((l) => <SelectItem key={l.id} value={l.id}>{l.title}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={split} onValueChange={(v) => setSplit(v as "train" | "eval")}>
                <SelectTrigger className="w-44" aria-label="Use"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="train">Training</SelectItem>
                  <SelectItem value="eval">Unseen test</SelectItem>
                </SelectContent>
              </Select>
              <Button disabled={scenario.trim().length < 3 || addCase.isPending} onClick={() => addCase.mutate()}>Add case</Button>
            </div>
          </div>
          {cases.length === 0 ? (
            <p className="text-sm text-muted-foreground">No cases yet.</p>
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {cases.map((c) => (
                <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-sm [overflow-wrap:anywhere]">{c.scenario}</p>
                    <p className="text-xs text-muted-foreground">{c.split === "eval" ? "Unseen test" : "Training"} · {titleOf(c.expected_lesson_id)}</p>
                  </div>
                  <Button variant="ghost" size="sm" disabled={removeCase.isPending} onClick={() => removeCase.mutate(c.id)}>Delete</Button>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="practice" className="space-y-4 pt-4">
          <p className="max-w-3xl text-sm text-muted-foreground">Try a situation against the approved lessons as they are now, before anything is released. This does not change what customers see.</p>
          <Textarea rows={3} value={practice} onChange={(e) => setPractice(e.target.value)} placeholder="Describe a situation a founder or executive might bring." aria-label="Practice scenario" />
          <Button disabled={practice.trim().length < 3 || runPractice.isPending} onClick={() => runPractice.mutate()}>{runPractice.isPending ? "Selecting…" : "See which method is picked"}</Button>
          {practiceOut && (
            <div className="space-y-2 border-t border-border pt-4 text-sm">
              {practiceOut.lessons === 0 ? (
                <p>No approved lessons yet, so nothing can be selected.</p>
              ) : practiceOut.picked ? (
                <>
                  <p><span className="font-semibold">{practiceOut.picked.title}</span> <span className="text-muted-foreground">· match {practiceOut.score}{practiceOut.runnerUp ? ` · next closest: ${practiceOut.runnerUp}` : ""}</span></p>
                  {practiceOut.picked.action && <p><span className="font-medium">Do:</span> {practiceOut.picked.action}</p>}
                  {practiceOut.picked.ideal_answer && <p className="whitespace-pre-wrap text-muted-foreground"><span className="font-medium text-foreground">Ideal answer:</span> {practiceOut.picked.ideal_answer}</p>}
                </>
              ) : (
                <p>Held back: no approved method matched closely enough (best match {practiceOut.score}{practiceOut.runnerUp ? `, ${practiceOut.runnerUp}` : ""}).</p>
              )}
            </div>
          )}
        </TabsContent>

        <TabsContent value="release" className="space-y-6 pt-4">
          <section className="space-y-2">
            <h2 className="text-base font-semibold">What this system is</h2>
            <p className="max-w-3xl text-sm text-muted-foreground">
              An example-based selector: it compares the words in a message with your approved lessons and training cases and picks the closest method, or none. It is trained here, instantly, at no cost. The language model itself is not retrained and its weights are not changed.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold">Test the candidate</h2>
            <p className="text-sm text-muted-foreground">{approved.length} approved lesson(s) · {cases.filter((c) => c.split === "train").length} training case(s) · {cases.filter((c) => c.split === "eval").length} unseen test case(s)</p>
            <Button variant="outline" disabled={runEval.isPending} onClick={() => runEval.mutate()}>{runEval.isPending ? "Testing…" : "Run test on unseen cases"}</Button>
            {evaluation && (
              <div className="space-y-2 text-sm">
                <p className="text-xs text-muted-foreground">{evaluation.system}</p>
                {evaluation.metrics.total === 0 ? (
                  <p>No usable unseen test cases, so there is no accuracy to report. Add some under Cases.</p>
                ) : (
                  <p>
                    <span className="font-semibold">{evaluation.metrics.correct} of {evaluation.metrics.total} correct ({pct(evaluation.metrics.accuracy)})</span> on unseen cases
                    {evaluation.metrics.abstainTotal > 0 ? ` · held back correctly ${evaluation.metrics.abstainCorrect} of ${evaluation.metrics.abstainTotal}` : ""}.
                  </p>
                )}
                {evaluation.metrics.misses.length > 0 && (
                  <ul className="space-y-1 text-muted-foreground">
                    {evaluation.metrics.misses.map((m, i) => (
                      <li key={i} className="[overflow-wrap:anywhere]">“{m.text}” — expected {m.expected ? (evaluation.titles[m.expected] ?? "?") : "none"}, got {m.got ? (evaluation.titles[m.got] ?? "?") : "none"}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-semibold">Release</h2>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What changed in this release (optional)" aria-label="Release note" className="max-w-xl" maxLength={400} />
            <div className="flex flex-wrap gap-2">
              <Button disabled={approved.length === 0 || !evaluation?.metrics.total} onClick={() => setConfirmRelease(true)}>Release to this environment</Button>
              <Button variant="outline" onClick={download}>Export approved methods</Button>
            </div>
            {(!evaluation?.metrics.total || approved.length === 0) && <p className="text-xs text-muted-foreground">Approve a lesson and run a test on unseen cases before releasing.</p>}
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold">Release history</h2>
            {releases.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing has been released.</p>
            ) : (
              <ul className="divide-y divide-border border-y border-border">
                {releases.map((r) => (
                  <li key={r.id} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                    <div className="min-w-0 text-sm">
                      <p className="font-medium">Release {r.version}{r.is_active ? " · live" : ""}</p>
                      <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                        {new Date(r.created_at).toLocaleString()} · {r.metrics.lessons} method(s) · {r.metrics.total > 0 ? `${r.metrics.correct}/${r.metrics.total} unseen cases correct (${pct(r.metrics.accuracy)})` : "not tested on unseen cases"}
                        {r.note ? ` · ${r.note}` : ""}
                      </p>
                    </div>
                    {r.is_active ? (
                      <Button variant="outline" size="sm" disabled={activate.isPending} onClick={() => activate.mutate({ releaseId: r.id, on: false })}>Turn off</Button>
                    ) : (
                      <Button variant="outline" size="sm" disabled={activate.isPending} onClick={() => activate.mutate({ releaseId: r.id, on: true })}>Roll back to this</Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">Rolling back changes which methods are used from now on. It never edits or deletes anyone's past conversations.</p>
          </section>
        </TabsContent>
      </Tabs>
        </div>
      </details>

      <Dialog open={!!draft} onOpenChange={(v) => !v && setDraft(null)}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit lesson" : "New lesson"}</DialogTitle>
            <DialogDescription>Saved for editors only. It reaches customers only after it is approved and released.</DialogDescription>
          </DialogHeader>
          {draft && (
            <form className="space-y-3" onSubmit={(e) => (e.preventDefault(), save.mutate(draft))}>
              <div><Label htmlFor="l-title">Name</Label><Input id="l-title" value={draft.title} maxLength={160} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></div>
              {FIELDS.map((f) => (
                <div key={f.key}>
                  <Label htmlFor={`l-${f.key}`}>{f.label}</Label>
                  <Textarea id={`l-${f.key}`} rows={f.rows} value={String(draft[f.key] ?? "")} placeholder={f.hint} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
                </div>
              ))}
              <div className="grid gap-3 sm:grid-cols-2">
                <div><Label htmlFor="l-source">Source</Label><Input id="l-source" value={draft.source} placeholder="Where this comes from" onChange={(e) => setDraft({ ...draft, source: e.target.value })} /></div>
                <div><Label htmlFor="l-tags">Tags</Label><Input id="l-tags" value={draft.tags} placeholder="negotiation, pricing" onChange={(e) => setDraft({ ...draft, tags: e.target.value })} /></div>
                <div>
                  <Label>Domain</Label>
                  <Select value={draft.domain} onValueChange={(v) => setDraft({ ...draft, domain: v })}>
                    <SelectTrigger aria-label="Domain"><SelectValue /></SelectTrigger>
                    <SelectContent>{DOMAINS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Status</Label>
                  <Select value={draft.status} onValueChange={(v) => setDraft({ ...draft, status: v as Draft["status"] })}>
                    <SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="draft">Draft</SelectItem>
                      <SelectItem value="approved">Approved for release</SelectItem>
                      <SelectItem value="archived">Archived</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
                <Button type="submit" disabled={draft.title.trim().length < 2 || save.isPending}>{save.isPending ? "Saving…" : "Save lesson"}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!removing} onOpenChange={(v) => !v && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this lesson?</AlertDialogTitle>
            <AlertDialogDescription>“{removing?.title}” and the cases labelled with it will be deleted. Releases already made keep their copy.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(e) => (e.preventDefault(), removing && remove.mutate(removing.id))}>Delete lesson</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmRelease} onOpenChange={setConfirmRelease}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Release to this environment?</AlertDialogTitle>
            <AlertDialogDescription>
              {approved.length} approved method(s) become the default for everyone using this environment, replacing {active ? `release ${active.version}` : "built-in rules only"}.{" "}
              {evaluation && evaluation.metrics.total > 0 ? `Last test: ${evaluation.metrics.correct} of ${evaluation.metrics.total} unseen cases correct.` : "This candidate has not been tested on unseen cases in this session."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => (e.preventDefault(), release.mutate())}>{release.isPending ? "Releasing…" : "Release"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageContainer>
  );
}
