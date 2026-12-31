// Pure rules for asking again for the same message: one reply row per message,
// the earlier answers kept exactly as written, and decided cards never reopened.
import type { Proposal } from "./coachTypes";

export const MAX_REVISIONS = 20;

export type ReplyRevision = { content: string; mode: string | null; citations: unknown; at: string };

const FILLER = new Set(["the", "a", "an", "my", "our", "to", "for", "of", "on", "in", "and", "with"]);
const words = (title: string) =>
  new Set(
    title
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w && !FILLER.has(w)),
  );

/** The same thing reworded ("Draft investor update" / "Draft the investor update") counts as the same card. */
export function sameCard(a: Proposal, b: Proposal): boolean {
  if (a.type !== b.type) return false;
  const x = words(a.title);
  const y = words(b.title);
  if (x.size === 0 || y.size === 0) return a.title.trim().toLowerCase() === b.title.trim().toLowerCase();
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return shared / (x.size + y.size - shared) >= 0.6;
}

/** Cards already saved or dismissed stay as they are; a new card for the same thing is dropped. */
export function mergeRetryProposals(old: Proposal[], fresh: Proposal[]): Proposal[] {
  const decided = old.filter((p) => p.status !== "proposed");
  const kept = [...decided];
  for (const p of fresh) {
    if (kept.some((k) => sameCard(k, p))) continue;
    kept.push(p);
  }
  return kept;
}

export function revisionsOf(meta: unknown): ReplyRevision[] {
  const list = meta && typeof meta === "object" && !Array.isArray(meta) ? (meta as Record<string, unknown>)["revisions"] : null;
  return Array.isArray(list) ? (list as ReplyRevision[]) : [];
}

/** The answer being replaced is appended, untouched, to the reply's revision list. */
export function withRevision(oldMeta: unknown, nextMeta: Record<string, unknown>, prior: ReplyRevision): Record<string, unknown> {
  return { ...nextMeta, revisions: [...revisionsOf(oldMeta), prior] };
}

/** One earlier answer as shown to its owner: exact text, never cards or actions. */
export type ReplyVersion = { content: string; mode: string | null; writtenAt: string | null };

const isoOrNull = (v: unknown): string | null => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);

/**
 * Earlier answers oldest first, text untouched. A revision records when it was replaced, so the
 * first answer was written when the reply was created and each later one when the one before it was replaced.
 */
export function versionList(meta: unknown, createdAt: string | null): { earlier: ReplyVersion[]; currentAt: string | null } {
  const raw = revisionsOf(meta).filter((r) => r && typeof r === "object" && typeof (r as ReplyRevision).content === "string");
  const earlier = raw.map((r, i): ReplyVersion => ({
    content: r.content,
    mode: typeof r.mode === "string" ? r.mode : null,
    writtenAt: i === 0 ? isoOrNull(createdAt) : isoOrNull(raw[i - 1]?.at),
  }));
  return { earlier, currentAt: raw.length ? isoOrNull(raw[raw.length - 1]?.at) : isoOrNull(createdAt) };
}

/** A row the signed-in person cannot read comes back as nothing, never as someone else's text. */
export function versionsFromRow(row: { meta: unknown; created_at: string } | null | undefined) {
  return row ? versionList(row.meta, row.created_at) : null;
}

export const retryLimitReached = (revisionCount: number) => revisionCount >= MAX_REVISIONS;

/** Position among versions, 1-based; the last position is the current answer. */
export function stepVersion(position: number, total: number, by: -1 | 1): number {
  return Math.min(Math.max(position + by, 1), Math.max(total, 1));
}
