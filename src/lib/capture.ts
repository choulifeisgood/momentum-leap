// Hand-off of text into an unsent chat draft: /#am-capture=<encoded text>.
// The hash is removed from the address bar immediately and nothing is sent.
const PREFIX = "#am-capture=";
const KEY = "silicon.capture";

/** Session flags decided once, when the signed-in app first opens. */
export const launch = { reopenLatest: false };

export function hasCapture(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.hash.startsWith(PREFIX) || window.sessionStorage.getItem(KEY) != null;
}

/** Reads capture text from the address, strips the hash at once, and returns the text. */
export function takeCaptureHash(): string | null {
  if (typeof window === "undefined" || !window.location.hash.startsWith(PREFIX)) return null;
  const raw = window.location.hash.slice(PREFIX.length);
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  try {
    return decodeURIComponent(raw).slice(0, 8000) || null;
  } catch {
    return null;
  }
}

export function stashCapture(text: string) {
  window.sessionStorage.setItem(KEY, text);
}

export function popCapture(): string | null {
  const v = window.sessionStorage.getItem(KEY);
  if (v != null) window.sessionStorage.removeItem(KEY);
  return v;
}

// Messages that could not be delivered are kept on this device so a retry
// survives a reload. They are removed as soon as the server has them.
const OUTBOX = "silicon.outbox";
export type OutboxItem = { conversationId: string; id: string; content: string; created_at: string };

export function readOutbox(userId: string): OutboxItem[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(`${OUTBOX}:${userId}`) ?? "[]") as unknown;
    return Array.isArray(v) ? (v as OutboxItem[]) : [];
  } catch {
    return [];
  }
}
export function putOutbox(userId: string, item: OutboxItem) {
  try {
    window.localStorage.setItem(`${OUTBOX}:${userId}`, JSON.stringify([...readOutbox(userId).filter((x) => x.id !== item.id), item].slice(-30)));
  } catch {
    /* storage unavailable: the retry still works until the page closes */
  }
}
export function dropOutbox(userId: string, id: string) {
  try {
    window.localStorage.setItem(`${OUTBOX}:${userId}`, JSON.stringify(readOutbox(userId).filter((x) => x.id !== id)));
  } catch {
    /* nothing to clean */
  }
}
