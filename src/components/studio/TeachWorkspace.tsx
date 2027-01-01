import { rehearseGuidance, getAiStatus } from "@/lib/coach.functions";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  activateGuidance,
  applyGuidance,
  getTeach,
  removeTeachNote,
  saveTeachNote,
  type TeachNote,
} from "@/lib/studio.functions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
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

const MAX_FILE = 200_000;
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";

/** One place for the founder to teach in plain English: write, preview exactly what chat will read, apply, or go back. */
export function TeachWorkspace() {
  const qc = useQueryClient();
  const run = useServerFn(rehearseGuidance);
  const checkAI = useServerFn(getAiStatus);
  const model = useQuery({ queryKey: ["studio-model-status"], queryFn: () => checkAI(), retry: false });
  const [ideal, setIdeal] = useState("");
  const [pairs, setPairs] = useState<Array<{ question: string; answer: string }>>([]);
  const [situation, setSituation] = useState("");
  const rehearsal = useMutation({ mutationFn: (data: { text: string; situation: string }) => run({ data }) });
  const loadFn = useServerFn(getTeach);
  const saveFn = useServerFn(saveTeachNote);
  const removeFn = useServerFn(removeTeachNote);
  const applyFn = useServerFn(applyGuidance);
  const activateFn = useServerFn(activateGuidance);
  const teach = useQuery({ queryKey: ["teach"], queryFn: () => loadFn(), retry: false });
  const refresh = () => qc.invalidateQueries({ queryKey: ["teach"] });

  const [body, setBody] = useState("");
  const [example, setExample] = useState("");
  const [showExample, setShowExample] = useState(false);
  const [editing, setEditing] = useState<TeachNote | null>(null);
  const [over, setOver] = useState(false);
  const [confirm, setConfirm] = useState<
    | null
    | { kind: "apply" }
    | { kind: "restore"; id: string; version: number }
    | { kind: "off"; id: string; version: number }
  >(null);
  const [changeNote, setChangeNote] = useState("");
  const areaRef = useRef<HTMLTextAreaElement>(null);

  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "That didn't work. Nothing was changed.");
  const reset = () => {
    setBody("");
    setExample("");
    setShowExample(false);
    setEditing(null);
  };
  const save = useMutation({
    mutationFn: () =>
      saveFn({
        data: {
          ...(editing ? { id: editing.id } : {}),
          body,
          example: showExample ? example : "",
          source: editing?.source ?? "",
        },
      }),
    onSuccess: () => {
      reset();
      refresh();
      toast.success("Draft saved. It is not live until you apply an update.");
    },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: (id: string) => removeFn({ data: { id } }),
    onSuccess: refresh,
    onError: fail,
  });
  const apply = useMutation({
    mutationFn: () => applyFn({ data: { note: changeNote } }),
    onSuccess: (r) => {
      setConfirm(null);
      if (!r.ok) return void toast.error(r.message);
      setChangeNote("");
      refresh();
      toast.success(`Version ${r.version} is now live in the ${r.environment} app.`);
    },
    onError: fail,
  });
  const activate = useMutation({
    mutationFn: (v: { id: string; on: boolean }) => activateFn({ data: v }),
    onSuccess: () => {
      setConfirm(null);
      refresh();
      toast.success("Live version changed.");
    },
    onError: fail,
  });

  // Dropped .txt and .md files are read in the browser and added to the box for review; nothing is saved until Save draft.
  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const parts: string[] = [];
    for (const f of Array.from(files)) {
      if (!/\.(txt|md|markdown)$/i.test(f.name) && !f.type.startsWith("text/")) {
        toast.error(`${f.name} is not a text or Markdown file.`);
        continue;
      }
      if (f.size > MAX_FILE) {
        toast.error(`${f.name} is over 200 KB. Paste the part you want instead.`);
        continue;
      }
      parts.push(await f.text());
    }
    const merged = [body.trim(), ...parts].filter(Boolean).join("\n\n");
    if (merged.length > 6000)
      return void toast.error("This would exceed 6,000 characters. Split it into notes. Nothing was added.");
    if (parts.length) setBody(merged);
  };

  if (teach.isPending)
    return <div className="h-40 animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" aria-label="Loading" />;
  if (teach.isError || !teach.data?.editor) {
    return (
      <div className="rounded-xl border border-border p-4 text-sm">
        The teaching workspace could not be loaded.{" "}
        <button type="button" className="font-medium underline underline-offset-2" onClick={() => teach.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  const d = teach.data;
  const live = d.versions.find((v) => v.is_active);
  const liveNotes = d.notes.filter(
    (n) => d.liveText.includes(n.body) && (!n.example || d.liveText.includes(n.example)),
  );
  const incomplete = d.notes.filter(
    (n) => !d.previewText.includes(n.body) || (n.example && !d.previewText.includes(n.example)),
  );
  const activeReview = rehearsal.variables?.text === d.previewText && rehearsal.variables?.situation === situation;
  const audience =
    d.environment === "published"
      ? "the published app that customers use"
      : "the preview only — customers on the published app are not affected";
  const drafts = d.notes.filter((n) => n.status === "draft").length;

  return (
    <section aria-labelledby="teach-heading" className="mx-auto w-full max-w-3xl">
      <h1 id="teach-heading" className="text-2xl font-semibold tracking-tight md:text-3xl">
        Teach Silicon AI
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Write a rule, a correction, an example or how you think about business, in plain English. Updates here apply to{" "}
        {audience}.{" "}
        {live
          ? `Version ${live.version} is live.`
          : "No founder version is live yet, so chat uses the built-in defaults."}
      </p>

      <aside className="mt-4 rounded-2xl border bg-muted/40 p-4 text-sm" aria-live="polite">
        <strong>
          {live ? "Live version " + live.version : "Built-in guidance"} · {liveNotes.length} of {d.notes.length} current
          notes fully matched
        </strong>
        <p className="mt-1 text-muted-foreground">
          {model.data?.available
            ? "Gemini can use the active guidance. Test how it responds below."
            : model.isError
              ? "Gemini status unavailable."
              : (model.data?.reason ?? "Checking Gemini availability…")}{" "}
          Rules-based replies do not use your free-form notes. Applying notes does not train model weights.
        </p>
        {incomplete.length > 0 && (
          <p role="alert" className="mt-2 font-medium">
            Some text is missing from the preview. Shorten your notes before applying. The full guidance limit is 12,000
            characters.
          </p>
        )}
      </aside>
      <form
        className="mt-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (body.trim()) save.mutate();
        }}
      >
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void addFiles(e.dataTransfer.files);
          }}
          className={cn(
            "rounded-[26px] border bg-background p-2 shadow-xs transition-colors focus-within:border-foreground/40",
            over ? "border-primary bg-primary/5" : "border-border",
          )}
        >
          <label htmlFor="teach-body" className="sr-only">
            What should Silicon AI learn?
          </label>
          <textarea
            id="teach-body"
            ref={areaRef}
            value={body}
            maxLength={6000}
            onPaste={(e) => {
              const el = e.currentTarget;
              if (
                body.length - (el.selectionEnd - el.selectionStart) + e.clipboardData.getData("text/plain").length >
                6000
              ) {
                e.preventDefault();
                toast.error("Paste up to 6,000 characters per note. Nothing was cut or saved.");
              }
            }}
            rows={5}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && body.trim()) {
                e.preventDefault();
                save.mutate();
              }
            }}
            placeholder="e.g. When someone asks for a discount, restate the outcome they are buying before any number. Never drop price in the first reply."
            className="block max-h-[50dvh] min-h-32 w-full resize-y bg-transparent px-3 py-2 text-base outline-hidden placeholder:text-muted-foreground"
          />
          {showExample && (
            <div className="border-t border-border px-3 pb-1 pt-2">
              <label htmlFor="teach-example" className="text-xs font-medium text-muted-foreground">
                Example (optional)
              </label>
              <textarea
                id="teach-example"
                value={example}
                maxLength={3000}
                rows={2}
                onChange={(e) => setExample(e.target.value)}
                placeholder="A situation and the reply you would want."
                className="mt-1 block w-full resize-y bg-transparent text-sm outline-hidden placeholder:text-muted-foreground"
              />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-1">
            <div className="flex flex-wrap items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11 md:min-h-9"
                aria-expanded={showExample}
                onClick={() => setShowExample((v) => !v)}
              >
                {showExample ? "Remove example" : "Add an example"}
              </Button>
              <span className="hidden text-xs text-muted-foreground sm:inline">
                Paste text or Markdown, or drop a .txt or .md file.
              </span>
            </div>
            <div className="flex items-center gap-2">
              {editing && (
                <Button type="button" variant="ghost" size="sm" className="min-h-11 md:min-h-9" onClick={reset}>
                  Cancel edit
                </Button>
              )}
              <Button
                type="submit"
                className="min-h-11 rounded-full px-5 md:min-h-9"
                disabled={!body.trim() || save.isPending}
              >
                {save.isPending ? "Saving…" : editing ? "Save changes" : "Save draft"}
              </Button>
            </div>
          </div>
        </div>
      </form>

      <h2 className="mt-8 text-sm font-medium text-muted-foreground">Your notes ({d.notes.length})</h2>
      {d.notes.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Nothing taught yet. Your first saved note appears here as a draft.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
          {d.notes.map((n) => (
            <li key={n.id} className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
              <div className="min-w-0">
                <p className="max-h-48 overflow-auto whitespace-pre-wrap break-words text-sm">{n.body}</p>
                {n.example && (
                  <p className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-xs text-muted-foreground">
                    Example: {n.example}
                  </p>
                )}
                <p className="mt-1 text-xs text-muted-foreground">
                  {liveNotes.includes(n) ? "Full text in live guidance" : "Current text not fully live"} ·{" "}
                  {when(n.updated_at)}
                </p>
              </div>
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 md:min-h-9"
                  onClick={() => {
                    setEditing(n);
                    setBody(n.body);
                    setExample(n.example);
                    setShowExample(!!n.example);
                    areaRef.current?.focus();
                  }}
                >
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 md:min-h-9"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(n.id)}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-8 rounded-xl border border-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">Preview</h2>
            <p className="text-sm text-muted-foreground">
              {d.changed
                ? `This is what chat will read after you apply${drafts ? `, including ${drafts} draft note${drafts === 1 ? "" : "s"}` : ""}.`
                : "This matches what is live. There is nothing new to apply."}
            </p>
          </div>
          <Button
            className="min-h-11 rounded-full px-5 md:min-h-9"
            disabled={!d.changed || incomplete.length > 0}
            onClick={() => setConfirm({ kind: "apply" })}
          >
            Apply update
          </Button>
        </div>
        <div className="mt-4 space-y-3 border-t pt-4">
          <h3 className="font-semibold">How would Silicon AI answer?</h3>
          <p className="text-sm text-muted-foreground">
            Try a situation using the saved preview. Only the preview and situation go to Gemini. This does not change
            live chat.
          </p>
          <Textarea
            value={situation}
            maxLength={1500}
            onChange={(e) => setSituation(e.target.value)}
            placeholder="A founder missed a launch deadline twice. What would you say?"
            aria-label="Situation to rehearse"
          />
          <Button
            type="button"
            disabled={!model.data?.available || !situation.trim() || rehearsal.isPending || incomplete.length > 0}
            onClick={() => rehearsal.mutate({ text: d.previewText, situation })}
          >
            {rehearsal.isPending ? "Checking…" : "Show interpretation and sample reply"}
          </Button>
          {activeReview && rehearsal.isError && <p role="alert">{rehearsal.error.message}</p>}
          {activeReview && rehearsal.data && (
            <p className="whitespace-pre-wrap break-words text-sm">{rehearsal.data}</p>
          )}
          <button
            type="button"
            className="block text-sm underline"
            onClick={() => {
              reset();
              setBody("When " + situation.trim() + ", respond by ");
              setShowExample(true);
              areaRef.current?.focus();
            }}
            disabled={!!body.trim() || !!editing || !situation.trim()}
          >
            Write a correction and preferred answer
          </button>
          <p className="text-xs text-muted-foreground">
            Save your correction as a draft and try it again. Apply only when satisfied.
          </p>
        </div>
        <details className="mt-4 rounded-xl border p-3">
          <summary className="cursor-pointer text-sm font-medium">
            Prepare Gemini training examples · {pairs.length}
          </summary>
          <p className="my-2 text-sm text-muted-foreground">
            Enter a fictional situation above and your ideal reply below. Examples stay in this tab until you leave.
            Download before closing. Only these pairs go into the file. No customer records, private messages or account
            data are pulled in.
          </p>
          <Textarea
            aria-label="Ideal response"
            value={ideal}
            onChange={(e) => setIdeal(e.target.value)}
            placeholder="Write the complete answer you would want Silicon AI to give."
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={!situation.trim() || !ideal.trim()}
              onClick={() => {
                setPairs((prev) => [
                  ...prev.filter((p) => p.question !== situation.trim()),
                  { question: situation.trim(), answer: ideal.trim() },
                ]);
                setIdeal("");
                setSituation("");
              }}
            >
              Save example in this tab
            </Button>
            <Button
              type="button"
              disabled={!pairs.length}
              onClick={() => {
                const jsonl =
                  pairs
                    .map((p) =>
                      JSON.stringify({
                        contents: [
                          { role: "user", parts: [{ text: p.question }] },
                          { role: "model", parts: [{ text: p.answer }] },
                        ],
                      }),
                    )
                    .join("\n") + "\n";
                const url = URL.createObjectURL(new Blob([jsonl], { type: "application/x-ndjson" }));
                const a = document.createElement("a");
                a.href = url;
                a.download = "silicon-examples.jsonl";
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 3000);
              }}
            >
              Download JSONL
            </Button>
          </div>
          {pairs.map((p) => (
            <div key={p.question} className="mt-2 flex items-center gap-2 text-sm">
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left underline"
                onClick={() => {
                  setSituation(p.question);
                  setIdeal(p.answer);
                }}
              >
                {p.question}
              </button>
              <button type="button" onClick={() => setPairs((prev) => prev.filter((x) => x !== p))}>
                Remove
              </button>
            </div>
          ))}
          <p className="mt-2 text-xs text-muted-foreground">
            A training job is separate and may cost money. Downloading never starts a job.
          </p>
        </details>
        <details className="mt-4">
          <summary className="cursor-pointer text-sm">
            Exact guidance · {d.previewText.length} / 12,000 characters
          </summary>
          <pre
            tabIndex={0}
            aria-label="Guidance preview"
            className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 text-xs leading-relaxed"
          >
            {d.previewText}
          </pre>
        </details>
        <p className="mt-3 text-xs text-muted-foreground">
          This text is read alongside each message, by the optional language model and by local coaching, which quotes
          the note that fits. It is added to your approved methods, not in place of them. It does not retrain or
          fine-tune a model, and it cannot change privacy rules, what connected accounts allow, fixed commitments or the
          need to confirm actions. Customers never see your drafts, and their conversations are never copied here.
        </p>
      </div>

      <h2 className="mt-8 text-sm font-medium text-muted-foreground">Versions in the {d.environment} app</h2>
      {d.versions.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No versions yet. Built-in guidance {d.builtIn} is in use.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
          {d.versions.map((v) => (
            <li key={v.id} className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div className="min-w-0 text-sm">
                <p className="font-medium">
                  Version {v.version}{" "}
                  {v.is_active && (
                    <span className="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      Live
                    </span>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {v.notes} note{v.notes === 1 ? "" : "s"} · {when(v.created_at)}
                  {v.note ? ` · ${v.note}` : ""}
                </p>
              </div>
              {v.is_active ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11 md:min-h-9"
                  onClick={() => setConfirm({ kind: "off", id: v.id, version: v.version })}
                >
                  Turn off
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11 md:min-h-9"
                  onClick={() => setConfirm({ kind: "restore", id: v.id, version: v.version })}
                >
                  Roll back to this
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === "apply"
                ? "Apply this update?"
                : confirm?.kind === "restore"
                  ? `Roll back to version ${confirm.version}?`
                  : `Turn off version ${confirm?.kind === "off" ? confirm.version : ""}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === "apply"
                ? `The previewed guidance becomes a new version for ${audience}. Earlier versions are kept, so you can roll back.`
                : confirm?.kind === "restore"
                  ? `Chat in the ${d.environment} app goes back to reading that version. Your notes and customers' history are not changed.`
                  : `Chat in the ${d.environment} app goes back to the built-in defaults until you apply or restore a version.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {confirm?.kind === "apply" && (
            <div>
              <label htmlFor="teach-change" className="text-sm font-medium">
                What changed (optional)
              </label>
              <Textarea
                id="teach-change"
                rows={2}
                maxLength={400}
                value={changeNote}
                onChange={(e) => setChangeNote(e.target.value)}
                className="mt-1"
              />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={apply.isPending || activate.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (!confirm) return;
                if (confirm.kind === "apply") apply.mutate();
                else activate.mutate({ id: confirm.id, on: confirm.kind === "restore" });
              }}
            >
              {confirm?.kind === "apply" ? "Apply update" : confirm?.kind === "restore" ? "Roll back" : "Turn off"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
