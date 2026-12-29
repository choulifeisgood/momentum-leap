// Server-only: each signed-in user's own Gmail, read-only, through the per-user connector.
// Nothing is stored: results and excerpts go straight back to the person who asked.
import { GMAIL_CONNECTOR, GMAIL_SCOPES, MAX_RESULTS, buildBatch, cleanQuery, parseBatch, toExcerpt, toSummary, validMessageId, type GmailMessage, type MailExcerpt, type MailSummary } from "@/lib/gmail";

const GATEWAY = "https://connector-gateway.lovable.dev";
const clientKey = () => process.env["GOOGLE_MAIL_APP_USER_CONNECTOR_CLIENT_API_KEY"] ?? "";

export type MailStatus = { configured: boolean; connected: boolean };
/** ok: usable. setup: the operator has not linked a Google client. none: this user has not connected. reconnect: access must be renewed. error: Gmail could not be reached. */
export type MailState = "ok" | "setup" | "none" | "reconnect" | "error";

async function keyFor(userId: string) {
  const { getConnectionKeyForUser } = await import("@/lib/appUserConnections.server");
  return getConnectionKeyForUser(userId, GMAIL_CONNECTOR);
}

export async function mailStatus(userId: string): Promise<MailStatus> {
  return { configured: !!clientKey(), connected: !!(await keyFor(userId)) };
}

export async function startMailConnect(userId: string, returnUrl: string): Promise<{ authorizationUrl: string }> {
  const key = clientKey();
  if (!key) throw new Error("Gmail is not set up for this app yet.");
  const { authorizeAppUserOAuth } = await import("@/integrations/lovable/appUserConnector");
  const { authorizationUrl } = await authorizeAppUserOAuth({
    gatewayBaseUrl: GATEWAY,
    connectorId: GMAIL_CONNECTOR,
    appUserId: userId,
    clientAPIKey: key,
    returnUrl,
    credentialsConfiguration: { scopes: GMAIL_SCOPES },
  });
  return { authorizationUrl };
}

export async function completeMailConnect(userId: string, code: string): Promise<{ ok: true }> {
  const { exchangeAppUserOAuthCode } = await import("@/integrations/lovable/appUserConnector");
  const { saveConnectionKeyForUser } = await import("@/lib/appUserConnections.server");
  const { connectionAPIKey, connectorId } = await exchangeAppUserOAuthCode(GATEWAY, code);
  if (connectorId !== GMAIL_CONNECTOR) throw new Error("OAuth completion returned the wrong connector");
  await saveConnectionKeyForUser(userId, connectorId, connectionAPIKey);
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

async function call(key: string, path: string, init?: RequestInit) {
  const { callAsAppUser } = await import("@/integrations/lovable/appUserConnector");
  const headers = new Headers(init?.headers);
  headers.set("X-Lovable-Required-Scopes", GMAIL_SCOPES.join(" "));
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
  if (!q) return { state: "ok", results: [] };

  const list = await call(key, `/gmail/v1/users/me/messages?${new URLSearchParams({ q, maxResults: String(MAX_RESULTS), fields: "messages/id" })}`);
  if (!list.ok) return { state: await failure(userId, list), results: [] };
  const ids = (((await list.json()) as { messages?: Array<{ id?: string }> }).messages ?? [])
    .map((m) => String(m.id ?? ""))
    .filter(validMessageId)
    .slice(0, MAX_RESULTS);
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

export async function readMail(userId: string, id: string): Promise<{ state: MailState; message: MailExcerpt | null }> {
  if (!validMessageId(id)) return { state: "error", message: null };
  if (!clientKey()) return { state: "setup", message: null };
  const key = await keyFor(userId);
  if (!key) return { state: "none", message: null };
  const res = await call(key, `/gmail/v1/users/me/messages/${id}?format=full&fields=id,snippet,payload`);
  if (!res.ok) return { state: await failure(userId, res), message: null };
  return { state: "ok", message: toExcerpt((await res.json()) as GmailMessage) };
}

/** Where Google sends the person back. Behind the sandbox the forwarded host is the real one. */
export function mailReturnUrl(request: Request, path: string): string {
  const url = new URL(request.url);
  const sandboxHost = url.hostname === "localhost" ? request.headers.get("x-forwarded-host") : null;
  return new URL(path, sandboxHost ? `https://${sandboxHost}` : url.origin).toString();
}
