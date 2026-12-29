import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import { evaluateSelector, selectMethod, SELECTOR_SYSTEM, trainSelector, unseenCases, promotionGap, type Evaluation, type LabelledCase } from "@/lib/selector";
import { currentEnvironment } from "@/lib/environment.server";
import { lessonText, type ReleaseLesson, type ReleaseSnapshot } from "@/lib/studio.server";

type Sb = SupabaseClient<Database>;
const Uuid = z.string().uuid();
const LESSON_COLS = "id,title,domain,principle,applies_when,abstain_when,action,why,ask_or_defer,ideal_answer,counterexample,source,tags,status,updated_at";

// Membership is decided by the database from the signed-in session. Row-level
// rules on every studio table enforce the same check a second time.
async function isEditor(sb: Sb): Promise<boolean> {
  const { data, error } = await sb.rpc("is_studio_editor");
  return !error && data === true;
}
async function assertEditor(sb: Sb) {
  if (!(await isEditor(sb))) throw new Error("Only the founder or an authorised editor can use the studio.");
}

export const getStudioAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ editor: boolean }> => ({ editor: await isEditor(context.supabase) }));

export type StudioLesson = ReleaseLesson & { status: "draft" | "approved" | "archived"; updated_at: string };
export type StudioCase = { id: string; scenario: string; expected_lesson_id: string | null; split: "train" | "eval"; source: string };
export type StudioRelease = {
  id: string;
  version: number;
  note: string;
  system_type: string;
  metrics: Evaluation & { trainCases: number; lessons: number };
  is_active: boolean;
  activated_at: string | null;
  created_at: string;
};
export type StudioData = {
  editor: boolean;
  environment: "preview" | "published";
  lessons: StudioLesson[];
  cases: StudioCase[];
  releases: StudioRelease[];
  events: Array<{ id: string; release_id: string; action: string; created_at: string }>;
};

export const getStudio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<StudioData> => {
    const sb = context.supabase;
    if (!(await isEditor(sb))) return { editor: false, environment: currentEnvironment(), lessons: [], cases: [], releases: [], events: [] };
    const [lessons, cases, releases, events] = await Promise.all([
      sb.from("studio_lessons").select(LESSON_COLS).order("updated_at", { ascending: false }).limit(500),
      sb.from("studio_cases").select("id,scenario,expected_lesson_id,split,source").order("created_at", { ascending: false }).limit(1000),
      sb.from("studio_releases").select("id,version,note,system_type,metrics,is_active,activated_at,created_at").eq("environment", currentEnvironment()).order("version", { ascending: false }).limit(50),
      sb.from("studio_release_events").select("id,release_id,action,created_at").order("created_at", { ascending: false }).limit(50),
    ]);
    return {
      editor: true,
      environment: currentEnvironment(),
      lessons: (lessons.data ?? []) as StudioLesson[],
      cases: (cases.data ?? []) as StudioCase[],
      releases: (releases.data ?? []) as unknown as StudioRelease[],
      events: events.data ?? [],
    };
  });

const text = (max: number) => z.string().max(max).default("");
const LessonInput = z.object({
  id: Uuid.optional(),
  title: z.string().trim().min(2).max(160),
  domain: z.enum(["psychology", "productivity", "sales", "business"]).default("business"),
  principle: text(4000),
  applies_when: text(2000),
  abstain_when: text(2000),
  action: text(2000),
  why: text(2000),
  ask_or_defer: text(2000),
  ideal_answer: text(6000),
  counterexample: text(4000),
  source: text(400),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  status: z.enum(["draft", "approved", "archived"]).default("draft"),
});

export const saveLesson = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => LessonInput.parse(i))
  .handler(async ({ data, context }): Promise<{ id: string }> => {
    const sb = context.supabase;
    await assertEditor(sb);
    const { id, ...row } = data;
    if (id) {
      const { data: upd, error } = await sb.from("studio_lessons").update(row).eq("id", id).select("id").maybeSingle();
      if (error || !upd) throw new Error("Could not save the lesson.");
      return { id: upd.id };
    }
    const { data: ins, error } = await sb.from("studio_lessons").insert({ ...row, created_by: context.userId }).select("id").single();
    if (error || !ins) throw new Error("Could not save the lesson.");
    return { id: ins.id };
  });

export const deleteLesson = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: Uuid }).parse(i))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    await assertEditor(context.supabase);
    const { error } = await context.supabase.from("studio_lessons").delete().eq("id", data.id);
    if (error) throw new Error("Could not delete the lesson.");
    return { ok: true };
  });

export const importLessons = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        domain: z.enum(["psychology", "productivity", "sales", "business"]),
        source: z.string().max(400),
        items: z.array(z.object({ title: z.string().trim().min(2).max(160), content: z.string().max(4000) })).min(1).max(60),
      })
      .parse(i),
  )
  .handler(async ({ data, context }): Promise<{ added: number }> => {
    await assertEditor(context.supabase);
    // Imported text always lands as a draft: it is data to review, never live guidance.
    const rows = data.items.map((s) => ({ title: s.title, principle: s.content, domain: data.domain, source: data.source, status: "draft", created_by: context.userId }));
    const { error } = await context.supabase.from("studio_lessons").insert(rows);
    if (error) throw new Error("Could not import the lessons.");
    return { added: rows.length };
  });

export const saveCases = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        cases: z
          .array(z.object({ scenario: z.string().trim().min(3).max(2000), expectedLessonId: Uuid.nullable(), split: z.enum(["train", "eval"]), source: z.string().max(400).default("") }))
          .min(1)
          .max(200),
      })
      .parse(i),
  )
  .handler(async ({ data, context }): Promise<{ added: number }> => {
    await assertEditor(context.supabase);
    const rows = data.cases.map((c) => ({ scenario: c.scenario, expected_lesson_id: c.expectedLessonId, split: c.split, source: c.source, created_by: context.userId }));
    const { error } = await context.supabase.from("studio_cases").insert(rows);
    if (error) throw new Error("Could not save the cases.");
    return { added: rows.length };
  });

export const deleteCase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: Uuid }).parse(i))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    await assertEditor(context.supabase);
    const { error } = await context.supabase.from("studio_cases").delete().eq("id", data.id);
    if (error) throw new Error("Could not delete the case.");
    return { ok: true };
  });

// --- training, evaluation, release -----------------------------------------

async function buildCandidate(sb: Sb) {
  const [lessonsRes, casesRes] = await Promise.all([
    sb.from("studio_lessons").select(LESSON_COLS).eq("status", "approved").limit(500),
    sb.from("studio_cases").select("scenario,expected_lesson_id,split").limit(2000),
  ]);
  const lessons = ((lessonsRes.data ?? []) as StudioLesson[]).map(({ status: _s, updated_at: _u, ...l }): ReleaseLesson => l);
  const ids = new Set(lessons.map((l) => l.id));
  // A case labelled with a method that is not approved is left out of both sets.
  const usable = (casesRes.data ?? []).filter((c) => c.expected_lesson_id == null || ids.has(c.expected_lesson_id));
  const toCase = (c: { scenario: string; expected_lesson_id: string | null }): LabelledCase => ({ text: c.scenario, lessonId: c.expected_lesson_id });
  const train = usable.filter((c) => c.split === "train").map(toCase);
  const unseen = unseenCases(train, usable.filter((c) => c.split === "eval").map(toCase));
  const model = trainSelector(
    lessons.map((l) => ({ id: l.id, text: lessonText(l) })),
    train,
  );
  const metrics = { ...evaluateSelector(model, unseen), trainCases: train.length, lessons: lessons.length };
  return { lessons, model, metrics, train };
}

export type StudioEvaluation = { system: string; metrics: StudioRelease["metrics"]; titles: Record<string, string> };

export const evaluateStudio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<StudioEvaluation> => {
    await assertEditor(context.supabase);
    const c = await buildCandidate(context.supabase);
    return { system: SELECTOR_SYSTEM, metrics: c.metrics, titles: Object.fromEntries(c.lessons.map((l) => [l.id, l.title])) };
  });

export type PracticeResult = { picked: ReleaseLesson | null; score: number; runnerUp: string | null; lessons: number };

export const practiceStudio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ text: z.string().trim().min(3).max(2000) }).parse(i))
  .handler(async ({ data, context }): Promise<PracticeResult> => {
    await assertEditor(context.supabase);
    const c = await buildCandidate(context.supabase);
    const pick = selectMethod(c.model, data.text);
    return {
      picked: c.lessons.find((l) => l.id === pick.id) ?? null,
      score: Math.round(pick.score * 100) / 100,
      runnerUp: c.lessons.find((l) => l.id === pick.runnerUp?.id)?.title ?? null,
      lessons: c.lessons.length,
    };
  });

async function activate(sb: Sb, releaseId: string | null, action: "release" | "rollback" | "deactivate", userId: string, eventFor: string) {
  const { error } = await sb.rpc("activate_studio_release", { release_id: eventFor, turn_on: releaseId != null, event_action: action });
  if (error) throw new Error("Could not switch releases. The previous release is unchanged.");
}

export const releaseStudio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ note: z.string().max(400).default("") }).parse(i))
  .handler(async ({ data, context }): Promise<{ ok: true; version: number } | { ok: false; message: string }> => {
    const sb = context.supabase;
    await assertEditor(sb);
    const c = await buildCandidate(sb);
    const gap = promotionGap(c.lessons.length, c.metrics.total);
    if (gap) return { ok: false, message: gap };
    const { data: last } = await sb.from("studio_releases").select("version").order("version", { ascending: false }).limit(1).maybeSingle();
    const version = (last?.version ?? 0) + 1;
    const snapshot: ReleaseSnapshot = { lessons: c.lessons, model: c.model, trainCases: c.train.length };
    const { data: ins, error } = await sb
      .from("studio_releases")
      .insert({ environment: currentEnvironment(), version, note: data.note, system_type: SELECTOR_SYSTEM, snapshot: snapshot as unknown as NonNullable<Json>, metrics: c.metrics as unknown as NonNullable<Json>, created_by: context.userId })
      .select("id")
      .single();
    if (error || !ins) return { ok: false, message: "Could not create the release." };
    await activate(sb, ins.id, "release", context.userId, ins.id);
    return { ok: true, version };
  });

export const activateRelease = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ releaseId: Uuid, on: z.boolean() }).parse(i))
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    await assertEditor(context.supabase);
    const { data: target } = await context.supabase.from("studio_releases").select("environment").eq("id", data.releaseId).maybeSingle();
    if (target?.environment !== currentEnvironment()) throw new Error("That release belongs to another environment.");
    await activate(context.supabase, data.on ? data.releaseId : null, data.on ? "rollback" : "deactivate", context.userId, data.releaseId);
    return { ok: true };
  });

export const exportStudio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = context.supabase;
    await assertEditor(sb);
    const c = await buildCandidate(sb);
    const { data: cases } = await sb.from("studio_cases").select("scenario,expected_lesson_id,split,source").limit(2000);
    const { data: active } = await sb.from("studio_releases").select("version,note,system_type,metrics,activated_at").eq("is_active", true).eq("environment", currentEnvironment()).maybeSingle();
    return {
      exported_at: new Date().toISOString(),
      format: "silicon-ai-methods/1",
      system: SELECTOR_SYSTEM,
      active_release: active ?? null,
      approved_lessons: c.lessons,
      labelled_cases: (cases ?? []).filter((x) => x.expected_lesson_id == null || c.lessons.some((l) => l.id === x.expected_lesson_id)),
    };
  });
