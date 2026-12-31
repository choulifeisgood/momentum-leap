// Paging back through one conversation. Messages are ordered newest first by (created_at, id),
// so two messages written at the same instant still have one fixed order and none is skipped.

export type MessageCursor = { before: string; beforeId: string };

/** A database timestamp exactly as it was handed out, so no precision is lost on the way back. */
export const validCursorTime = (v: string) => /^\d{4}-\d{2}-\d{2}[T ][0-9:.]{8,15}(Z|[+-]\d{2}(:?\d{2})?)?$/.test(v);
export const validCursorId = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** The filter for "strictly older than this message": an earlier time, or the same time and a smaller id. */
export function olderThanFilter(c: MessageCursor): string {
  if (!validCursorTime(c.before) || !validCursorId(c.beforeId)) throw new Error("Invalid cursor");
  return `created_at.lt."${c.before}",and(created_at.eq."${c.before}",id.lt.${c.beforeId})`;
}

type Keyed = { id: string; created_at: string };
const time = (r: Keyed) => Date.parse(r.created_at);

/** The same rule in plain code, used by tests and anywhere rows are already in memory. */
export function isOlder(row: Keyed, c: MessageCursor): boolean {
  const a = time(row);
  const b = Date.parse(c.before);
  return a < b || (a === b && row.id < c.beforeId);
}

/** Newest first, ties broken by id. */
export function newestFirst(a: Keyed, b: Keyed): number {
  return time(b) - time(a) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

/** From one extra row fetched, the page to show (oldest first) and where the next page starts. */
export function splitPage<T extends Keyed>(rowsNewestFirst: T[], size: number): { page: T[]; next: MessageCursor | null } {
  const kept = rowsNewestFirst.slice(0, size);
  const oldest = kept[kept.length - 1];
  return { page: [...kept].reverse(), next: rowsNewestFirst.length > size && oldest ? { before: oldest.created_at, beforeId: oldest.id } : null };
}
