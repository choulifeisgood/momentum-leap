import { retryLimitReached } from "@/lib/replyRevision";
// Schemas for the phone app's operations. These are the contract installed builds depend on: change additively.
import { z } from "zod/v4";

export const Tz = z.string().min(1).max(64);
export const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const Chat = z.object({ id: z.string(), title: z.string(), pinned: z.boolean(), lastMessageAt: z.string() });

export const Proposal = z.object({
  id: z.string(),
  type: z.string(),
  title: z.string(),
  why: z.string().optional(),
  minutes: z.number().optional(),
  start: z.string().nullable().optional(),
  date: z.string().optional(),
  deadline: z.string().optional(),
  successMetric: z.string().optional(),
  note: z.string().optional(),
  status: z.string(),
  savedId: z.string().optional(),
});

export const Citation = z.object({
  id: z.string(),
  title: z.string(),
  excerpt: z.string(),
  starter: z.boolean(),
  founder: z.boolean(),
  release: z.number().nullable(),
});

export const Message = z.object({
  id: z.string(),
  role: z.string(),
  // Exactly as written or generated: never trimmed, summarised or regenerated.
  content: z.string(),
  proposals: z.array(Proposal),
  citations: z.array(Citation),
  mode: z.string().nullable(),
  createdAt: z.string(),
  // Earlier answers kept for this reply, and whether it can still be asked again.
  revisions: z.number(),
  retryLimitReached: z.boolean(),
});

export const Task = z.object({
  id: z.string(),
  title: z.string(),
  status: z.string(),
  kind: z.string().nullable(),
  minutes: z.number().nullable(),
  start: z.string().nullable(),
  end: z.string().nullable(),
  day: z.string().nullable(),
  goalId: z.string().nullable(),
  goalTitle: z.string().nullable(),
  startedAt: z.string().nullable(),
  spentMinutes: z.number(),
  onGoogle: z.boolean(),
});

export const PlanItem = z.object({
  key: z.string(),
  title: z.string(),
  kind: z.string(),
  minutes: z.number(),
  priority: z.number(),
  fixed: z.boolean(),
  deadline: z.string().nullable(),
  startIso: z.string().nullable(),
  endIso: z.string().nullable(),
  label: z.string().nullable(),
  status: z.string(),
  reason: z.string().nullable(),
});

type RawProposal = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : undefined);

export function toProposal(p: RawProposal) {
  return {
    id: String(p["id"] ?? ""),
    type: String(p["type"] ?? "task"),
    title: String(p["title"] ?? ""),
    why: str(p["why"]),
    minutes: typeof p["minutes"] === "number" ? p["minutes"] : undefined,
    start: p["start"] === null ? null : str(p["start"]),
    date: str(p["date"]),
    deadline: str(p["deadline"]),
    successMetric: str(p["success_metric"]),
    note: str(p["note"]),
    status: String(p["status"] ?? "proposed"),
    savedId: str(p["saved_id"]),
  };
}

export function toCitation(c: Record<string, unknown>) {
  return {
    id: String(c["id"] ?? ""),
    title: String(c["title"] ?? ""),
    excerpt: String(c["excerpt"] ?? ""),
    starter: c["starter"] === true,
    founder: c["founder"] === true,
    release: typeof c["release"] === "number" ? c["release"] : null,
  };
}

export function toMessage(m: { id: string; role: string; content: string; proposals: unknown; citations: unknown; mode: string | null; created_at: string; revisions?: number | undefined; revision_count?: number | null | undefined }) {
  return {
    id: m.id,
    role: m.role,
    content: m.content,
    proposals: (Array.isArray(m.proposals) ? (m.proposals as RawProposal[]) : []).map(toProposal),
    citations: (Array.isArray(m.citations) ? (m.citations as Record<string, unknown>[]) : []).map(toCitation),
    mode: m.mode,
    createdAt: m.created_at,
    revisions: m.revisions ?? m.revision_count ?? 0,
    retryLimitReached: retryLimitReached(m.revisions ?? m.revision_count ?? 0),
  };
}
