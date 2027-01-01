// Server-only: each signed-in user's own Gmail through the per-user connector.
// Reading and writing are separate opt-ins. Nothing is stored: results, excerpts and drafts go straight
// between the person who asked and their own Gmail, and a send happens only on their confirmed request.
import { GMAIL_CONNECTOR, GMAIL_SCOPES, MAX_RESULTS, buildBatch, cleanQuery, parseBatch, toExcerpt, toSummary, validMessageId, type GmailMessage, type MailExcerpt, type MailSummary } from "@/lib/gmail";
import { GMAIL_COMPOSE_SCOPE, GMAIL_READ_SCOPE, accessFromScopes, checkDraft, rawFor, replyRefFrom, reviewLines, scopesFor, validDraftId, type DraftInput, type MailAccess, type ReplyRef } from "@/lib/gmailCompose";

const GATEWAY = "https://connector-gateway.lovable.dev";
const clientKey = () => process.env["GOOGLE_MAIL_APP_USER_CONNECTOR_CLIENT_API_KEY"] ?? "";

export type MailStatus = { configured: boolean; connected: boolean; read: boolean; compose: boolean };
/** ok: usable. setup: the operator has not linked a Google client. none: this user has not connected. reconnect: access must be renewed. error: Gmail could not be reached. */
export type MailState = "ok" | "setup" | "none" | "reconnect" | "error";

async function keyFor(userId: string) {
  const { getConnectionKeyForUser } = await import("@/lib/appUserConnections.server");
  return getConnectionKeyForUser(userId, GMAIL_CONNECTOR);
}

async function accessFor(userId: string): Promise<MailAccess> {
  const { getConnectionScopes } = await import("@/lib/appUserConnections.server");
  return accessFromScopes(await getConnectionScopes(userId, GMAIL_CONNECTOR));
}

export async function mailStatus(userId: string): Promise<MailStatus> {
  const connected = !!(await keyFor(userId));
  const access = connected ? await accessFor(userId) : { read: false, compose: false };
  return { configured: !!clientKey(), connected, ...access };
}

/** Consent for exactly the permissions the person ticked. Read-only unless they ask for more. */
export async function startMailConnect(userId: string, returnUrl: string, access: MailAccess = { read: true, compose: false }): Promise<{ authorizationUrl: string }> {
  const key = clientKey();
  if (!key) throw new Error("Gmail is not set up for this app yet.");
  const scopes = scopesFor(access);
  if (!scopes.length) throw new Error("Choose at least one Gmail permission.");
  const { authorizeAppUserOAuth } = await import("@/integrations/lovable/appUserConnector");
  const { authorizationUrl } = await authorizeAppUserOAuth({
    gatewayBaseUrl: GATEWAY,
    connectorId: GMAIL_CONNECTOR,
    appUserId: userId,
    clientAPIKey: key,
    returnUrl,
    credentialsConfiguration: { scopes },
  });
  return { authorizationUrl };
}

export async function completeMailConnect(userId: string, code: string, access: MailAccess = { read: true, compose: false }): Promise<{ ok: true }> {
  const { exchangeAppUserOAuthCode } = await import("@/integrations/lovable/appUserConnector");
  const { saveConnectionKeyForUser } = await import("@/lib/appUserConnections.server");
  const { connectionAPIKey, connectorId } = await exchangeAppUserOAuthCode(GATEWAY, code);
  if (connectorId !== GMAIL_CONNECTOR) throw new Error("OAuth completion returned the wrong connector");
  // What the person asked for is recorded for display; every call still names the scope it needs, so the gateway refuses a grant without it.
  await saveConnectionKeyForUser(userId, connectorId, connectionAPIKey, scopesFor(access));
  return { ok: true };
}

export async function disconnectMail(userId: string): Promise<{ ok: true }> {
  const key = await keyFor(userId);
  const { deleteConnectionForUser } = await import("@/lib/appUserConnections.server");
  if (key) {
    const { disconnectAppUser } = await import("@/integrations/lovable/appUserConnector");
    try {
      await disconnectAppUser({ gatewayBaseUrl: GATEWAY, connectionAPIKey: key, connectorId: GMAIL_CONNECTOR });
    } catch (e) {
      console.error("[gmail] gateway disconnect failed; clearing the local connection", e);
    }
  }
  await deleteConnectionForUser(userId, GMAIL_CONNECTOR);
  return { ok: true };
}

async function call(key: string, path: string, init?: RequestInit, scopes: string[] = [GMAIL_READ_SCOPE]) {
  const { callAsAppUser } = await import("@/integrations/lovable/appUserConnector");
  const headers = new Headers(init?.headers);
  headers.set("X-Lovable-Required-Scopes", scopes.join(" "));
  return callAsAppUser({ gatewayBaseUrl: GATEWAY, connectionAPIKey: key, connectorId: GMAIL_CONNECTOR, path, init: { ...init, headers } });
}

/** Classifies a failed reply. A dead key is forgotten so the user sees "not connected". */
async function failure(userId: string, res: Response): Promise<MailState> {
  const text = await res.text().catch(() => "");
  let type = "";
  try {
    type = String((JSON.parse(text) as { type?: unknown }).type ?? "");
  } catch {
    /* not JSON */
  }
  if (res.status === 401 && type === "unknown_connection_api_key") {
    const { deleteConnectionForUser } = await import("@/lib/appUserConnections.server");
    await deleteConnectionForUser(userId, GMAIL_CONNECTOR);
    return "none";
  }
  if (res.status === 401 && type.startsWith("credential_")) return "reconnect";
  console.error(`[gmail] request failed [${res.status}]: ${text.slice(0, 300)}`);
  return "error";
}

export async function searchMail(userId: string, query: string): Promise<{ state: MailState; results: MailSummary[] }> {
  const q = cleanQuery(query);
  if (!clientKey()) return { state: "setup", results: [] };
  const key = await keyFor(userId);
  if (!key) return { state: "none", results: [] };
  if (!(await accessFor(userId)).read) return { state: "reconnect", results: [] };
  if (!q) return { state: "ok", results: [] };
  return summariesFor(userId, key, new URLSearchParams({ q, maxResults: String(MAX_RESULTS), fields: "messages/id" }), MAX_RESULTS);
}

export type MailLabel = { id: string; name: string };

/** The person's own label names, so they can choose which ones a brief may look in. */
export async function mailLabels(userId: string): Promise<{ state: MailState; labels: MailLabel[] }> {
  if (!clientKey()) return { state: "setup", labels: [] };
  const key = await keyFor(userId);
  if (!key) return { state: "none", labels: [] };
  if (!(await accessFor(userId)).read) return { state: "reconnect", labels: [] };
  const res = await call(key, "/gmail/v1/users/me/labels?fields=labels(id,name,type)");
  if (!res.ok) return { state: await failure(userId, res), labels: [] };
  const all = ((await res.json()) as { labels?: Array<{ id?: string; name?: string; type?: string }> }).labels ?? [];
  const hidden = new Set(["SPAM", "TRASH", "DRAFT", "CHAT", "UNREAD", "SENT"]);
  const labels = all
    .filter((l) => typeof l.id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(l.id) && !hidden.has(l.id) && !l.id.startsWith("CATEGORY_"))
    .map((l) => ({ id: String(l.id), name: String(l.name ?? l.id).replace(/[\u0000-\u001f\u007f]+/g, " ").slice(0, 80) }))
    .sort((x, y) => Number(y.id === "INBOX") - Number(x.id === "INBOX") || x.name.localeCompare(y.name))
    .slice(0, 100);
  return { state: "ok", labels };
}

/** Sender, subject, date and preview of recent mail in chosen labels. Bodies are not opened and nothing is stored. */
export async function recentMail(userId: string, opts: { labelIds: string[]; days: number; max: number }): Promise<{ state: MailState; results: MailSummary[] }> {
  if (!clientKey()) return { state: "setup", results: [] };
  const key = await keyFor(userId);
  if (!key) return { state: "none", results: [] };
  if (!(await accessFor(userId)).read) return { state: "reconnect", results: [] };
  const max = Math.min(10, Math.max(1, opts.max));
  const days = Math.min(30, Math.max(1, Math.trunc(opts.days) || 1));
  const labels = opts.labelIds.filter((l) => /^[A-Za-z0-9_-]{1,80}$/.test(l)).slice(0, 5);
  // One bounded list per label (Gmail treats several labelIds as "all of them"), read at the same time.
  const lists = await Promise.all((labels.length ? labels : ["INBOX"]).map((l) => summariesFor(userId, key, new URLSearchParams({ q: `newer_than:${days}d`, labelIds: l, maxResults: String(max), fields: "messages/id" }), max)));
  const ok = lists.filter((l) => l.state === "ok");
  if (!ok.length) return { state: lists[0]?.state ?? "error", results: [] };
  const seen = new Set<string>();
  const results = ok.flatMap((l) => l.results).filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
  results.sort((x, y) => (Date.parse(y.date) || 0) - (Date.parse(x.date) || 0));
  return { state: "ok", results: results.slice(0, max) };
}

async function summariesFor(userId: string, key: string, params: URLSearchParams, max: number): Promise<{ state: MailState; results: MailSummary[] }> {
  const list = await call(key, `/gmail/v1/users/me/messages?${params}`);
  if (!list.ok) return { state: await failure(userId, list), results: [] };
  const ids = (((await list.json()) as { messages?: Array<{ id?: string }> }).messages ?? [])
    .map((m) => String(m.id ?? ""))
    .filter(validMessageId)
    .slice(0, max);
  if (!ids.length) return { state: "ok", results: [] };

  const boundary = `silicon_${ids.length}_${ids[0]}`;
  const batch = await call(key, "/batch/gmail/v1", {
    method: "POST",
    headers: { "Content-Type": `multipart/mixed; boundary=${boundary}` },
    body: buildBatch(ids, boundary),
  });
  if (!batch.ok) return { state: await failure(userId, batch), results: [] };
  let parts: Array<{ status: number; json: unknown }>;
  try {
    parts = parseBatch(batch.headers.get("content-type") ?? "", await batch.text());
  } catch (e) {
    console.error("[gmail] batch reply could not be read", e);
    return { state: "error", results: [] };
  }
  const bad = parts.filter((p) => p.status < 200 || p.status >= 300);
  if (bad.length) console.error(`[gmail] ${bad.length} of ${parts.length} message lookups failed: ${bad.map((p) => p.status).join(",")}`);
  const found = new Map(parts.filter((p) => p.status >= 200 && p.status < 300).map((p) => [String((p.json as GmailMessage | null)?.id ?? ""), p.json as GmailMessage]));
  const results = ids.flatMap((id) => (found.has(id) ? [toSummary(found.get(id) as GmailMessage)] : []));
  if (!results.length && bad.length) return { state: "error", results: [] };
  return { state: "ok", results };
}

export type MailReply = ReplyRef & { to: string; subject: string };

export async function readMail(userId: string, id: string): Promise<{ state: MailState; message: MailExcerpt | null; reply: MailReply | null }> {
  if (!validMessageId(id)) return { state: "error", message: null, reply: null };
  if (!clientKey()) return { state: "setup", message: null, reply: null };
  const key = await keyFor(userId);
  if (!key) return { state: "none", message: null, reply: null };
  if (!(await accessFor(userId)).read) return { state: "reconnect", message: null, reply: null };
  const res = await call(key, `/gmail/v1/users/me/messages/${id}?format=full&fields=id,threadId,snippet,payload`);
  if (!res.ok) return { state: await failure(userId, res), message: null, reply: null };
  const m = (await res.json()) as GmailMessage;
  return { state: "ok", message: toExcerpt(m), reply: replyRefFrom(m) };
}

// --- Writing: drafts and sending, a separate permission ---------------------

/**
 * ok: done. setup / none: not connected. permission: drafts and sending was not allowed (or must be renewed).
 * denied: Google refused. gone: the draft no longer exists (already sent or deleted). invalid: the draft has a problem. error: Gmail could not be reached.
 */
export type ComposeState = "ok" | "setup" | "none" | "permission" | "denied" | "gone" | "invalid" | "error";
export type ComposeResult = { state: ComposeState; draftId: string | null; problems: string[]; sent: Array<{ label: string; value: string }> };
const result = (state: ComposeState, extra: Partial<ComposeResult> = {}): ComposeResult => ({ state, draftId: null, problems: [], sent: [], ...extra });

async function composeFailure(userId: string, res: Response): Promise<ComposeState> {
  const text = await res.text().catch(() => "");
  let type = "";
  try {
    type = String((JSON.parse(text) as { type?: unknown }).type ?? "");
  } catch {
    /* not JSON */
  }
  if (res.status === 401 && type === "unknown_connection_api_key") {
    const { deleteConnectionForUser } = await import("@/lib/appUserConnections.server");
    await deleteConnectionForUser(userId, GMAIL_CONNECTOR);
    return "none";
  }
  if (res.status === 401 && type.startsWith("credential_")) return "permission";
  // Status only: the reply can echo addresses or message text, which never goes into logs.
  console.error(`[gmail] write refused [${res.status}]`);
  if (res.status === 403) return "denied";
  if (res.status === 404) return "gone";
  if (res.status === 400) return "invalid";
  return "error";
}

async function composeKey(userId: string): Promise<{ key: string } | { state: ComposeState }> {
  if (!clientKey()) return { state: "setup" };
  const key = await keyFor(userId);
  if (!key) return { state: "none" };
  if (!(await accessFor(userId)).compose) return { state: "permission" };
  return { key };
}

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Creates or updates a draft in the person's own Gmail Drafts. Nothing is sent. */
export async function saveMailDraft(userId: string, input: DraftInput, draftId: string | null, boundary: string): Promise<ComposeResult> {
  const checked = checkDraft(input, false);
  if (!checked.ok) return result("invalid", { problems: checked.problems });
  if (draftId && !validDraftId(draftId)) return result("invalid", { problems: ["That draft could not be identified."] });
  const k = await composeKey(userId);
  if ("state" in k) return result(k.state);
  const message = { raw: rawFor(checked.draft, boundary), ...(checked.draft.reply ? { threadId: checked.draft.reply.threadId } : {}) };
  const res = draftId
    ? await call(k.key, `/gmail/v1/users/me/drafts/${draftId}?fields=id`, json("PUT", { message }), [GMAIL_COMPOSE_SCOPE])
    : await call(k.key, "/gmail/v1/users/me/drafts?fields=id", json("POST", { message }), [GMAIL_COMPOSE_SCOPE]);
  if (!res.ok) return result(await composeFailure(userId, res), { draftId });
  const id = String(((await res.json()) as { id?: unknown }).id ?? "");
  return validDraftId(id) ? result("ok", { draftId: id }) : result("error");
}

/**
 * Sends one saved draft. The draft is first rewritten with exactly the recipients, subject and text the person just confirmed,
 * so what leaves is what they reviewed. A draft that was already sent no longer exists, so a repeat cannot send twice.
 */
export async function sendMailDraft(userId: string, input: DraftInput, draftId: string, boundary: string): Promise<ComposeResult> {
  const checked = checkDraft(input, true);
  if (!checked.ok) return result("invalid", { problems: checked.problems, draftId });
  if (!validDraftId(draftId)) return result("invalid", { problems: ["Save the draft before sending."] });
  const saved = await saveMailDraft(userId, input, draftId, boundary);
  if (saved.state !== "ok" || !saved.draftId) return saved;
  const k = await composeKey(userId);
  if ("state" in k) return result(k.state, { draftId });
  const res = await call(k.key, "/gmail/v1/users/me/drafts/send?fields=id", json("POST", { id: saved.draftId }), [GMAIL_COMPOSE_SCOPE]);
  if (!res.ok) return result(await composeFailure(userId, res), { draftId });
  return result("ok", { sent: reviewLines(checked.draft) });
}

/** Where Google sends the person back. Behind the sandbox the forwarded host is the real one. */
export function mailReturnUrl(request: Request, path: string): string {
  const url = new URL(request.url);
  const sandboxHost = url.hostname === "localhost" ? request.headers.get("x-forwarded-host") : null;
  return new URL(path, sandboxHost ? `https://${sandboxHost}` : url.origin).toString();
}
