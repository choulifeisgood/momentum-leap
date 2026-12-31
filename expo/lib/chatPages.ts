// Pure rules for reading further back in a conversation or in the conversation list.

/** Which account, conversation and request a reply belongs to. */
export type Target = { userId: string; chatId: string | null; seq: number };

/** A reply is used only if nothing changed while it was on its way: same account, same conversation, same request. */
export function stillCurrent(started: Target, now: Target): boolean {
  return started.userId === now.userId && started.chatId === now.chatId && started.seq === now.seq;
}

/**
 * Puts an older page in front of what is shown. Rows already present are skipped, so nothing repeats,
 * and everything already on screen, unsent messages included, stays exactly as it is.
 */
export function mergeOlder<T extends { id: string }>(current: T[], older: T[]): T[] {
  const have = new Set(current.map((m) => m.id));
  const fresh: T[] = [];
  for (const m of older) {
    if (have.has(m.id)) continue;
    have.add(m.id);
    fresh.push(m);
  }
  return fresh.length ? [...fresh, ...current] : current;
}

/** Adds the next page of conversations after the ones shown, skipping any that moved between pages. */
export function mergeChats<T extends { id: string }>(current: T[], more: T[]): T[] {
  const have = new Set(current.map((c) => c.id));
  const fresh = more.filter((c) => (have.has(c.id) ? false : (have.add(c.id), true)));
  return fresh.length ? [...current, ...fresh] : current;
}
