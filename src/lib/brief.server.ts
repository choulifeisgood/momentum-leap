// Server-only: builds one person's brief on request from the sources they switched on.
// Each source is read at the same time under that person's own access, with a time limit, and a source that
// fails is named while the rest still show. Nothing fetched here is stored, sent to a model or written to logs.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { addDays, localDate, zonedToUtc } from "@/lib/schedule";
import { LIMITS, SOURCE_INFO, SOURCE_KEYS, buildBrief, defaultSettings, parseSettings, safeText, type Brief, type BriefChat, type BriefDoc, type BriefEvent, type BriefGoal, type BriefImport, type BriefMail, type BriefTask, type ContextSettings, type SourceKey, type SourceReport, type SourceState } from "@/lib/context";
import { MAX_PER_SAVE, MAX_SAVED, type ImportSource } from "@/lib/contextImport";

type Sb = SupabaseClient<Database>;
type Got<T> = { state: SourceState; items: T[]; note?: string };

export type BriefDeps = {
  now: () => number;
  timeoutMs?: number;
  own: () => Promise<{ goals: BriefGoal[]; tasks: BriefTask[] }>;
  events: (fromMs: number, toMs: number) => Promise<Got<BriefEvent>>;
  mail: (labelIds: string[], days: number) => Promise<Got<BriefMail>>;
  doc: (id: string) => Promise<Got<BriefDoc>>;
  chats: (sinceIso: string) => Promise<BriefChat[]>;
  imports: () => Promise<BriefImport[]>;
};

const TIMEOUT = Symbol("timeout");
async function bounded<T>(work: () => Promise<Got<T>>, ms: number): Promise<Got<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const out = await Promise.race([work(), new Promise<typeof TIMEOUT>((r) => (timer = setTimeout(() => r(TIMEOUT), ms)))]);
    return out === TIMEOUT ? { state: "timeout", items: [] } : out;
  } catch {
    return { state: "unavailable", items: [] };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
const ok = <T>(items: T[]): Got<T> => ({ state: items.length ? "ok" : "empty", items });

/** Reads only the sources that are on. A source that is off is never called. */
export async function gatherBrief(deps: BriefDeps, settings: ContextSettings, tz: string): Promise<Brief> {
  const now = deps.now();
  const ms = deps.timeoutMs ?? LIMITS.sourceTimeoutMs;
  const today = localDate(now, tz);
  const until = zonedToUtc(addDays(today, 2), "00:00", tz);
  const on = settings.sources;
  const skip = <T>(): Promise<Got<T>> => Promise.resolve({ state: "empty", items: [] });

  const ownWork = on.goals || on.tasks ? bounded(async () => ok([await deps.own()]), ms) : skip<{ goals: BriefGoal[]; tasks: BriefTask[] }>();
  const [own, events, mail, docs, chats, imports] = await Promise.all([
    ownWork,
    on.calendar ? bounded(() => deps.events(now, until), ms) : skip<BriefEvent>(),
    on.gmail ? bounded(() => deps.mail(settings.gmailLabels, settings.gmailDays), ms) : skip<BriefMail>(),
    on.docs
      ? Promise.all(settings.docs.slice(0, LIMITS.docs).map((d) => bounded(() => deps.doc(d.id), ms))).then((all): Got<BriefDoc> => {
          const items = all.flatMap((a) => a.items);
          const bad = all.find((a) => a.state !== "ok" && a.state !== "empty");
          return { state: items.length ? "ok" : (bad?.state ?? "empty"), items, note: !settings.docs.length ? "No documents chosen yet" : bad && items.length ? "Some documents couldn't be read" : undefined };
        })
      : skip<BriefDoc>(),
    on.chats ? bounded(async () => ok(await deps.chats(new Date(now - 14 * 86_400_000).toISOString())), ms) : skip<BriefChat>(),
    on.imports ? bounded(async () => ok(await deps.imports()), ms) : skip<BriefImport>(),
  ]);

  const goals = on.goals ? (own.items[0]?.goals ?? []) : [];
  const tasks = on.tasks ? (own.items[0]?.tasks ?? []) : [];
  const got: Record<SourceKey, { state: SourceState; count: number; note?: string }> = {
    calendar: { state: events.state, count: events.items.length, note: events.note },
    gmail: { state: mail.state, count: mail.items.length, note: mail.note },
    docs: { state: docs.state, count: docs.items.length, note: docs.note },
    chats: { state: chats.state, count: chats.items.length },
    goals: { state: own.state === "ok" ? (goals.length ? "ok" : "empty") : own.state, count: goals.length },
    tasks: { state: own.state === "ok" ? (tasks.length ? "ok" : "empty") : own.state, count: tasks.length },
    imports: { state: imports.state, count: imports.items.length },
  };
  const reports: SourceReport[] = SOURCE_KEYS.filter((k) => on[k]).map((k) => ({ source: k, name: SOURCE_INFO[k].name, state: got[k].state, count: got[k].count, note: got[k].note ?? "" }));
  return buildBrief(
    { now, tz, today, events: events.items.slice(0, LIMITS.events), tasks, goals, mail: mail.items.slice(0, LIMITS.mail), docs: docs.items, chats: chats.items.slice(0, LIMITS.chats), imports: imports.items.slice(0, LIMITS.imports) },
    reports,
  );
}

const DONE = new Set(["done", "completed", "complete", "skipped", "cancelled"]);

/** The real readers for one signed-in person. `sb` carries that person's own session, so row isolation applies. */
export function realDeps(sb: Sb, userId: string, tz: string): BriefDeps {
  return {
    now: () => Date.now(),
    own: async () => {
      const { loadCoachContext } = await import("@/lib/coachContext.server");
      const ctx = await loadCoachContext(sb, userId, tz, { calendar: false });
      const task = (missed: boolean) => (t: (typeof ctx.todayTasks)[number]): BriefTask => ({
        id: t.id,
        title: t.title,
        start: t.scheduled_start ? Date.parse(t.scheduled_start) : null,
        end: t.scheduled_end ? Date.parse(t.scheduled_end) : null,
        minutes: t.estimated_minutes,
        missed,
        done: DONE.has(t.status),
      });
      const missedIds = new Set(ctx.missed.map((t) => t.id));
      return {
        goals: ctx.outcomes.slice(0, 20).map((o) => ({ id: o.id, title: o.title, deadline: o.deadline, priority: o.priority })),
        tasks: [...ctx.todayTasks.filter((t) => !missedIds.has(t.id)).map(task(false)), ...ctx.missed.map(task(true))].slice(0, 60),
      };
    },
    events: async (fromMs, toMs) => {
      const { listCalendars, listEvents } = await import("@/lib/gcal.server");
      const cals = await listCalendars(userId);
      if (cals.state !== "ok") return { state: cals.state === "none" ? "not_connected" : cals.state === "reconnect" ? "reconnect" : "unavailable", items: [] };
      const r = await listEvents(userId, { calendarIds: cals.calendars.map((c) => c.id), fromMs, toMs, q: "" });
      if (r.state !== "ok") return { state: r.state === "none" ? "not_connected" : r.state === "reconnect" ? "reconnect" : "unavailable", items: [] };
      const names = new Map(r.calendars.map((c) => [c.id, c.name]));
      const items = r.events.map((e): BriefEvent => ({ id: e.id, title: e.title, start: e.start, end: e.end, allDay: e.allDay, calendar: names.get(e.calendarId) ?? "Calendar", link: /^https:\/\/(www\.)?google\.com\/calendar\//.test(e.link) ? e.link : null }));
      return { state: items.length ? "ok" : "empty", items, note: r.unavailable.length ? `Couldn't read: ${r.unavailable.map((n) => safeText(n, 40)).join(", ")}` : undefined };
    },
    mail: async (labelIds, days) => {
      const { recentMail } = await import("@/lib/gmail.server");
      const r = await recentMail(userId, { labelIds, days, max: LIMITS.mail });
      if (r.state !== "ok") return { state: r.state === "reconnect" ? "reconnect" : r.state === "error" ? "unavailable" : "not_connected", items: [] };
      return ok(r.results.map((m): BriefMail => ({ from: m.from, subject: m.subject, date: m.date, snippet: m.snippet, link: `https://mail.google.com/mail/u/0/#all/${m.id}` })));
    },
    doc: async (id) => {
      const { readDoc } = await import("@/lib/gdocs.server");
      const r = await readDoc(userId, id);
      if (r.state !== "ok" || !r.document) return { state: r.state === "reconnect" ? "reconnect" : r.state === "error" ? "unavailable" : "not_connected", items: [] };
      return ok([{ title: r.document.title, modified: r.document.modified, excerpt: r.document.excerpt.slice(0, 600), link: r.document.link }]);
    },
    chats: async (sinceIso) => {
      const { data, error } = await sb.from("conversation_messages").select("content,created_at").eq("user_id", userId).eq("role", "user").gte("created_at", sinceIso).order("created_at", { ascending: false }).limit(LIMITS.chats);
      if (error) throw new Error("chats unavailable");
      return (data ?? []).map((m) => ({ text: m.content.slice(0, 600), date: m.created_at }));
    },
    imports: async () => {
      const { data, error } = await sb.from("context_imports").select("title,source,occurred_at,body").eq("user_id", userId).order("created_at", { ascending: false }).limit(LIMITS.imports);
      if (error) throw new Error("imports unavailable");
      return (data ?? []).map((m) => ({ title: m.title, source: m.source, date: m.occurred_at, body: m.body }));
    },
  };
}

export function safeTz(tz: string): string {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

export async function loadSettings(sb: Sb, userId: string): Promise<ContextSettings> {
  const { data, error } = await sb.from("context_settings").select("sources,gmail_labels,gmail_days,docs,auto_refresh,last_checked_at").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Your context choices couldn't be loaded.");
  return data ? parseSettings(data) : defaultSettings();
}

export async function saveSettings(sb: Sb, userId: string, input: unknown): Promise<ContextSettings> {
  const s = parseSettings(input);
  const { error } = await sb.from("context_settings").upsert({ user_id: userId, sources: s.sources, gmail_labels: s.gmailLabels, gmail_days: s.gmailDays, docs: s.docs, auto_refresh: s.autoRefresh, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw new Error("Your choices weren't saved.");
  return loadSettings(sb, userId);
}

export async function briefFor(sb: Sb, userId: string, tz: string): Promise<{ brief: Brief; settings: ContextSettings }> {
  const settings = await loadSettings(sb, userId);
  const zone = safeTz(tz);
  const started = Date.now();
  const brief = await gatherBrief(realDeps(sb, userId, zone), settings, zone);
  // Status and duration only: no titles, senders or text reach the logs.
  console.info(`[brief] sources=${brief.sources.map((s) => `${s.source}:${s.state}`).join(",") || "none"} ms=${Date.now() - started}`);
  if (brief.sources.length) {
    const { error } = await sb.from("context_settings").upsert({ user_id: userId, last_checked_at: brief.checkedAt }, { onConflict: "user_id" });
    if (!error) settings.lastCheckedAt = brief.checkedAt;
  }
  return { brief, settings };
}

// ---- Reviewed imports ----

export type SavedImport = { id: string; source: string; title: string; occurredAt: string | null; messageCount: number; savedAt: string; preview: string };
export type ImportInput = { source: ImportSource; key: string; title: string; occurredAt: string | null; messageCount: number; body: string };

export async function listImports(sb: Sb, userId: string, q: string, offset: number): Promise<{ items: SavedImport[]; total: number; more: boolean }> {
  const term = q.replace(/[^\p{L}\p{N} ]+/gu, " ").trim().slice(0, 60);
  const size = 30;
  let query = sb.from("context_imports").select("id,source,title,occurred_at,message_count,created_at,body", { count: "exact" }).eq("user_id", userId);
  if (term) query = query.or(`title.ilike.%${term}%,body.ilike.%${term}%`);
  const { data, error, count } = await query.order("created_at", { ascending: false }).order("id").range(offset, offset + size - 1);
  if (error) throw new Error("Your imports couldn't be loaded.");
  const items = (data ?? []).map((r) => ({ id: r.id, source: r.source, title: r.title, occurredAt: r.occurred_at, messageCount: r.message_count, savedAt: r.created_at, preview: r.body.slice(0, 280) }));
  return { items, total: count ?? items.length, more: offset + items.length < (count ?? 0) };
}

export async function readImport(sb: Sb, userId: string, id: string): Promise<{ title: string; body: string } | null> {
  const { data, error } = await sb.from("context_imports").select("title,body").eq("user_id", userId).eq("id", id).maybeSingle();
  if (error) throw new Error("That import couldn't be opened.");
  return data;
}

/** Saves only what the person selected. Saving the same conversation again replaces it instead of duplicating it. */
export async function saveImports(sb: Sb, userId: string, items: ImportInput[]): Promise<{ saved: number; total: number }> {
  const batch = items.slice(0, MAX_PER_SAVE).filter((i) => i.body.trim() && i.title.trim() && i.key.trim());
  if (!batch.length) throw new Error("Choose at least one conversation.");
  const { count, error: countError } = await sb.from("context_imports").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if (countError) throw new Error("Nothing was saved. Try again.");
  if ((count ?? 0) + batch.length > MAX_SAVED + MAX_PER_SAVE) throw new Error(`You can keep up to ${MAX_SAVED} imported conversations. Remove some first.`);
  const rows = batch.map((i) => ({ user_id: userId, source: i.source, source_key: i.key.slice(0, 200), title: i.title.slice(0, 200), occurred_at: i.occurredAt, message_count: Math.max(0, Math.trunc(i.messageCount)), body: i.body.slice(0, 24_000) }));
  const { error } = await sb.from("context_imports").upsert(rows, { onConflict: "user_id,source,source_key" });
  if (error) throw new Error("Nothing was saved. Try again.");
  const after = await sb.from("context_imports").select("id", { count: "exact", head: true }).eq("user_id", userId);
  return { saved: rows.length, total: after.count ?? rows.length };
}

export async function removeImport(sb: Sb, userId: string, id: string): Promise<{ ok: true }> {
  const { error } = await sb.from("context_imports").delete().eq("user_id", userId).eq("id", id);
  if (error) throw new Error("That import wasn't removed.");
  return { ok: true };
}

/** Clears imported conversations and, when asked, the source choices too. Google connections are left as they are. */
export async function clearContext(sb: Sb, userId: string, what: "imports" | "all"): Promise<{ ok: true }> {
  const gone = await sb.from("context_imports").delete().eq("user_id", userId);
  if (gone.error) throw new Error("Nothing was cleared. Try again.");
  if (what === "all") {
    const reset = await sb.from("context_settings").delete().eq("user_id", userId);
    if (reset.error) throw new Error("Your imports were cleared, but your choices weren't reset. Try again.");
  }
  return { ok: true };
}
