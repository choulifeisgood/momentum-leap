// Pure, in-browser reading of chat exports the person picks from their own device.
// The file never leaves the device: only the conversations the person selects are saved, and only when they press Save.

export type ImportSource = "chatgpt" | "claude" | "whatsapp" | "messenger";
export const IMPORT_NAME: Record<ImportSource, string> = { chatgpt: "ChatGPT", claude: "Claude", whatsapp: "WhatsApp", messenger: "Messenger" };
export const MAX_FILE_BYTES = 150 * 1024 * 1024;
export const MAX_BODY = 20_000;
export const MAX_LISTED = 5_000;
export const MAX_PER_SAVE = 25;
export const MAX_SAVED = 300;

export type Parsed = { source: ImportSource; key: string; title: string; occurredAt: string | null; messageCount: number; body: string; truncated: boolean };
export type ParseResult = { source: ImportSource | null; conversations: Parsed[]; skipped: number; problem: string | null };

const clean = (s: unknown, max: number) =>
  String(s ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "")
    .slice(0, max);
const oneLine = (s: unknown, max: number) => clean(s, max * 2).replace(/\s+/g, " ").trim().slice(0, max);

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
const isoFrom = (v: unknown): string | null => {
  const ms = typeof v === "number" ? (v < 1e11 ? v * 1000 : v) : typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null;
};

function finish(source: ImportSource, key: string, title: string, occurredAt: string | null, lines: string[]): Parsed | null {
  const kept = lines.filter((l) => l.trim());
  if (!kept.length) return null;
  const full = kept.join("\n");
  return { source, key: oneLine(key, 180) || hash(`${title}${full.slice(0, 500)}`), title: oneLine(title, 180) || "Untitled conversation", occurredAt, messageCount: kept.length, body: clean(full, MAX_BODY), truncated: full.length > MAX_BODY };
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);

function fromChatGPT(c: Obj): Parsed | null {
  const nodes = Object.values(obj(c["mapping"]) ?? {})
    .map((n) => obj(obj(n)?.["message"]))
    .filter((m): m is Obj => !!m)
    .map((m) => {
      const role = String(obj(m["author"])?.["role"] ?? "");
      const parts = obj(m["content"])?.["parts"];
      const text = Array.isArray(parts) ? parts.filter((p) => typeof p === "string").join("\n") : "";
      return { role, text, at: Number(m["create_time"]) || 0 };
    })
    .filter((m) => (m.role === "user" || m.role === "assistant") && m.text.trim())
    .sort((a, b) => a.at - b.at);
  return finish("chatgpt", String(c["conversation_id"] ?? c["id"] ?? ""), String(c["title"] ?? ""), isoFrom(c["create_time"]), nodes.map((m) => `${m.role === "user" ? "You" : "ChatGPT"}: ${m.text}`));
}

function fromClaude(c: Obj): Parsed | null {
  const msgs = (Array.isArray(c["chat_messages"]) ? c["chat_messages"] : []).map(obj).filter((m): m is Obj => !!m);
  const lines = msgs.map((m) => {
    const content = Array.isArray(m["content"]) ? m["content"].map((p) => String(obj(p)?.["text"] ?? "")).join("\n") : "";
    const text = String(m["text"] ?? "") || content;
    return text.trim() ? `${m["sender"] === "human" ? "You" : "Claude"}: ${text}` : "";
  });
  return finish("claude", String(c["uuid"] ?? ""), String(c["name"] ?? ""), isoFrom(c["created_at"]), lines);
}

/** Messenger exports store UTF-8 bytes as Latin-1 characters; this puts accented text and emoji back. */
export function fixMessengerText(s: string): string {
  if (!/[\u0080-\u00ff]/.test(s) || /[^\u0000-\u00ff]/.test(s)) return s;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(s, (ch) => ch.charCodeAt(0)));
  } catch {
    return s;
  }
}

function fromMessenger(c: Obj): Parsed | null {
  const msgs = (Array.isArray(c["messages"]) ? c["messages"] : [])
    .map(obj)
    .filter((m): m is Obj => !!m && typeof m["content"] === "string")
    .sort((a, b) => (Number(a["timestamp_ms"]) || 0) - (Number(b["timestamp_ms"]) || 0));
  const title = fixMessengerText(String(c["title"] ?? ""));
  const first = msgs[0] ? isoFrom(Number(msgs[0]["timestamp_ms"])) : null;
  return finish("messenger", String(c["thread_path"] ?? `${title}${first ?? ""}`), title, first, msgs.map((m) => `${fixMessengerText(String(m["sender_name"] ?? "Someone"))}: ${fixMessengerText(String(m["content"]))}`));
}

const WA_LINE = /^\u200e?\[?(\d{1,4})[./-](\d{1,2})[./-](\d{2,4}),?\s+(\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s?[APap]\.?[Mm]\.?)?)\]?(?:\s[-–]\s|\s)([^:]{1,80}):\s([\s\S]*)$/;

/** WhatsApp "Export chat" text: one entry per day, so a long chat can be picked day by day. */
export function parseWhatsApp(text: string, fileName: string): Parsed[] {
  const name = oneLine(fileName.replace(/\.txt$/i, "").replace(/^WhatsApp Chat (with|-) /i, ""), 120) || "WhatsApp chat";
  type Row = { a: number; b: number; c: number; line: string };
  const rows: Row[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const m = WA_LINE.exec(raw.replace(/[\u202f\u00a0]/g, " "));
    if (m) rows.push({ a: Number(m[1]), b: Number(m[2]), c: Number(m[3]), line: `${m[5]!.trim()}: ${m[6]}` });
    else if (rows.length && raw.trim()) rows[rows.length - 1]!.line += `\n${raw}`;
  }
  if (!rows.length) return [];
  // Day/month order is not stated in the file: a value above 12 settles it, otherwise day-first is assumed.
  const yearFirst = rows.some((r) => r.a > 31);
  const monthFirst = !yearFirst && rows.some((r) => r.b > 12) && !rows.some((r) => r.a > 12);
  const days = new Map<string, string[]>();
  for (const r of rows) {
    const [y, mo, d] = yearFirst ? [r.a, r.b, r.c] : monthFirst ? [r.c, r.a, r.b] : [r.c, r.b, r.a];
    const year = y < 100 ? 2000 + y : y;
    const key = `${year}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    days.set(key, [...(days.get(key) ?? []), r.line]);
  }
  return [...days.entries()].flatMap(([day, lines]) => {
    const ok = !Number.isNaN(Date.parse(`${day}T12:00:00Z`));
    const p = finish("whatsapp", `${name}|${day}`, `${name} — ${day}`, ok ? `${day}T12:00:00.000Z` : null, lines);
    return p ? [p] : [];
  });
}

/** Works out which export this is and reads it. Unknown shapes are refused rather than guessed. */
export function parseExport(fileName: string, text: string): ParseResult {
  const none = (problem: string): ParseResult => ({ source: null, conversations: [], skipped: 0, problem });
  const trimmed = text.trimStart();
  if (!trimmed) return none("That file is empty.");
  if (trimmed[0] !== "[" && trimmed[0] !== "{") {
    const conversations = parseWhatsApp(text, fileName);
    return conversations.length ? { source: "whatsapp", conversations: conversations.slice(-MAX_LISTED).reverse(), skipped: Math.max(0, conversations.length - MAX_LISTED), problem: null } : none("This doesn't look like a WhatsApp chat export. Use Export chat, without media, and choose the .txt file.");
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return none("The file couldn't be read as JSON. Choose conversations.json from a ChatGPT or Claude export, or a message_1.json from Messenger.");
  }
  const one = obj(data);
  if (one && Array.isArray(one["messages"]) && Array.isArray(one["participants"])) {
    const p = fromMessenger(one);
    return p ? { source: "messenger", conversations: [p], skipped: 0, problem: null } : none("That Messenger file has no text messages.");
  }
  const list = Array.isArray(data) ? data : one && Array.isArray(one["conversations"]) ? (one["conversations"] as unknown[]) : null;
  if (!list) return none("This file isn't a ChatGPT, Claude, WhatsApp or Messenger export.");
  const firstObj = list.map(obj).find(Boolean);
  const source: ImportSource | null = firstObj && "mapping" in firstObj ? "chatgpt" : firstObj && "chat_messages" in firstObj ? "claude" : null;
  if (!source) return none("This file isn't a ChatGPT, Claude, WhatsApp or Messenger export.");
  const all = list.flatMap((c) => {
    const o = obj(c);
    const p = o ? (source === "chatgpt" ? fromChatGPT(o) : fromClaude(o)) : null;
    return p ? [p] : [];
  });
  all.sort((a, b) => (b.occurredAt ?? "").localeCompare(a.occurredAt ?? ""));
  return { source, conversations: all.slice(0, MAX_LISTED), skipped: list.length - Math.min(all.length, MAX_LISTED), problem: all.length ? null : "No conversations with text were found in that file." };
}

export function searchParsed(list: readonly Parsed[], q: string): Parsed[] {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [...list];
  return list.filter((c) => {
    const hay = `${c.title}\n${c.body}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}
