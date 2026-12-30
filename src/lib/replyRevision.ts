// Pure rules for asking again for the same message: one reply row per message,
// the earlier answers kept exactly as written, and decided cards never reopened.
import type { Proposal } from "./coachTypes";

export const MAX_REVISIONS = 20;

export type ReplyRevision = { content: string; mode: string | null; citations: unknown; at: string };

const key = (p: Proposal) => `${p.type}:${p.title.trim().toLowerCase().replace(/\s+/g, " ")}`;

/** Cards already saved or dismissed stay as they are; a new card for the same thing is dropped. */
export function mergeRetryProposals(old: Proposal[], fresh: Proposal[]): Proposal[] {
  const decided = old.filter((p) => p.status !== "proposed");
  const taken = new Set(decided.map(key));
  const added: Proposal[] = [];
  for (const p of fresh) {
    if (taken.has(key(p))) continue;
    taken.add(key(p));
    added.push(p);
  }
  return [...decided, ...added];
}

export function revisionsOf(meta: unknown): ReplyRevision[] {
  const list = meta && typeof meta === "object" && !Array.isArray(meta) ? (meta as Record<string, unknown>)["revisions"] : null;
  return Array.isArray(list) ? (list as ReplyRevision[]) : [];
}

/** The answer being replaced is appended, untouched, to the reply's revision list. */
export function withRevision(oldMeta: unknown, nextMeta: Record<string, unknown>, prior: ReplyRevision): Record<string, unknown> {
  return { ...nextMeta, revisions: [...revisionsOf(oldMeta), prior] };
}
