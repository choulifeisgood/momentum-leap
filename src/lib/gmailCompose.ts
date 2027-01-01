// Pure rules for writing mail: permissions, address checks and the exact message Gmail receives.
// A draft is only ever written or sent because the signed-in person pressed a button on text they reviewed.

export const GMAIL_READ_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
/** Create, edit and send drafts. Does not allow reading, deleting or labelling mail. */
export const GMAIL_COMPOSE_SCOPE = "https://www.googleapis.com/auth/gmail.compose";

export type MailAccess = { read: boolean; compose: boolean };
export const scopesFor = (a: MailAccess): string[] => [...(a.read ? [GMAIL_READ_SCOPE] : []), ...(a.compose ? [GMAIL_COMPOSE_SCOPE] : [])];
export const accessFromScopes = (scopes: readonly string[] | null | undefined): MailAccess => ({
  read: !!scopes?.includes(GMAIL_READ_SCOPE),
  compose: !!scopes?.includes(GMAIL_COMPOSE_SCOPE),
});

export const MAX_RECIPIENTS = 25;
export const MAX_SUBJECT = 250;
export const MAX_BODY = 20000;

export type ReplyRef = { threadId: string; messageId: string; references: string };
export type DraftInput = { to: string; cc: string; bcc: string; subject: string; body: string; reply?: ReplyRef | null | undefined };
export type CleanDraft = { to: string[]; cc: string[]; bcc: string[]; subject: string; body: string; reply: ReplyRef | null };

const ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const MESSAGE_ID = /^<[^<>\s]{1,300}>$/;
export const validThreadId = (id: string) => /^[A-Za-z0-9_-]{6,64}$/.test(id);
export const validDraftId = (id: string) => /^[A-Za-z0-9_-]{1,100}$/.test(id);

/** Splits a typed list. "Name <a@b.co>" is accepted and reduced to the address; anything else is reported, never guessed. */
export function parseAddresses(text: string): { ok: string[]; bad: string[] } {
  const ok: string[] = [];
  const bad: string[] = [];
  const seen = new Set<string>();
  for (const piece of text.split(/[,;\n]/)) {
    const raw = piece.trim();
    if (!raw) continue;
    const inner = /<([^<>]*)>\s*$/.exec(raw)?.[1]?.trim() ?? raw;
    if (!ADDRESS.test(inner)) {
      bad.push(raw.slice(0, 80));
      continue;
    }
    const key = inner.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    ok.push(inner);
  }
  return { ok, bad };
}

const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();

/** Checks what the person typed. A draft may be saved without recipients; sending needs at least one in To. */
export function checkDraft(d: DraftInput, forSend: boolean): { ok: true; draft: CleanDraft } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const to = parseAddresses(d.to);
  const cc = parseAddresses(d.cc);
  const bcc = parseAddresses(d.bcc);
  for (const [label, list] of [["To", to], ["Cc", cc], ["Bcc", bcc]] as const) {
    if (list.bad.length) problems.push(`${label} has an address that is not valid: ${list.bad.join(", ")}`);
  }
  if (to.ok.length + cc.ok.length + bcc.ok.length > MAX_RECIPIENTS) problems.push(`Use ${MAX_RECIPIENTS} recipients or fewer.`);
  const subject = oneLine(d.subject);
  if (subject.length > MAX_SUBJECT) problems.push(`Keep the subject under ${MAX_SUBJECT} characters.`);
  const body = d.body.replace(/\r\n?/g, "\n");
  if (body.length > MAX_BODY) problems.push(`Keep the message under ${MAX_BODY.toLocaleString("en-US")} characters.`);
  if (forSend) {
    if (!to.ok.length) problems.push("Add at least one address in To.");
    if (!subject) problems.push("Add a subject.");
    if (!body.trim()) problems.push("Write the message.");
  }
  let reply: ReplyRef | null = null;
  if (d.reply) {
    if (!validThreadId(d.reply.threadId) || !MESSAGE_ID.test(d.reply.messageId)) problems.push("The message being replied to could not be identified. Start the reply again.");
    else reply = { threadId: d.reply.threadId, messageId: d.reply.messageId, references: d.reply.references.split(/\s+/).filter((r) => MESSAGE_ID.test(r)).slice(-20).join(" ") };
  }
  if (problems.length) return { ok: false, problems };
  return { ok: true, draft: { to: to.ok, cc: cc.ok, bcc: bcc.ok, subject, body, reply } };
}

function b64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
const wrap76 = (s: string) => s.replace(/(.{76})/g, "$1\r\n");
const encodedHeader = (v: string) => (/^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${b64(v)}?=`);
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function replySubject(subject: string): string {
  const s = oneLine(subject);
  return /^re\s*:/i.test(s) ? s : `Re: ${s || "(no subject)"}`;
}

/** The RFC 2822 message for a checked draft. Gmail adds From and Date itself. */
export function buildMessage(d: CleanDraft, boundary: string): string {
  const lines: string[] = [];
  if (d.to.length) lines.push(`To: ${d.to.join(", ")}`);
  if (d.cc.length) lines.push(`Cc: ${d.cc.join(", ")}`);
  if (d.bcc.length) lines.push(`Bcc: ${d.bcc.join(", ")}`);
  lines.push(`Subject: ${encodedHeader(d.subject)}`);
  if (d.reply) {
    lines.push(`In-Reply-To: ${d.reply.messageId}`);
    lines.push(`References: ${[d.reply.references, d.reply.messageId].filter(Boolean).join(" ")}`);
  }
  const html = `<div style="white-space:pre-wrap">${escapeHtml(d.body)}</div>`;
  lines.push(
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(b64(d.body.replace(/\n/g, "\r\n"))),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(b64(html)),
    `--${boundary}--`,
    "",
  );
  return lines.join("\r\n");
}

/** Gmail's "raw" field: the message as URL-safe base64. */
export function rawFor(d: CleanDraft, boundary: string): string {
  return b64(buildMessage(d, boundary)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** What the confirmation shows, and exactly what will be sent. */
export function reviewLines(d: CleanDraft): Array<{ label: string; value: string }> {
  return [
    { label: "To", value: d.to.join(", ") },
    ...(d.cc.length ? [{ label: "Cc", value: d.cc.join(", ") }] : []),
    ...(d.bcc.length ? [{ label: "Bcc", value: d.bcc.join(", ") }] : []),
    { label: "Subject", value: d.subject },
    ...(d.reply ? [{ label: "Thread", value: "Sent as a reply in the original conversation" }] : []),
  ];
}

type Header = { name?: string; value?: string };
/** Reply details from a message the person opened. Null when the message has no usable id. */
export function replyRefFrom(m: { threadId?: string; payload?: { headers?: Header[] } }): (ReplyRef & { to: string; subject: string }) | null {
  const h = (name: string) => m.payload?.headers?.find((x) => x.name?.toLowerCase() === name)?.value?.trim() ?? "";
  const messageId = h("message-id");
  const threadId = String(m.threadId ?? "");
  if (!validThreadId(threadId) || !MESSAGE_ID.test(messageId)) return null;
  const to = parseAddresses(h("reply-to") || h("from")).ok.join(", ");
  return { threadId, messageId, references: h("references"), to, subject: replySubject(h("subject")) };
}
