// Server-only: each signed-in user's own Google Docs, read-only, through two per-user connections:
// Drive (file details, to find a Doc by name) and Docs (to read the one Doc the user chose).
// Nothing is stored: results and excerpts go straight back to the person who asked.
import { DOC_MIME, MAX_DOC_RESULTS, cleanDocQuery, connectorFor, driveQuery, partForConnector, scopesFor, toDocExcerpt, toDocSummaries, validDocId, type DocExcerpt, type DocPart, type DocSummary, type DriveFile, type GoogleDoc } from "@/lib/gdocs";

const GATEWAY = "https://connector-gateway.lovable.dev";
const clientKey = (part: DocPart) => process.env[part === "drive" ? "GOOGLE_DRIVE_APP_USER_CONNECTOR_CLIENT_API_KEY" : "GOOGLE_DOCS_APP_USER_CONNECTOR_CLIENT_API_KEY"] ?? "";

type PartStatus = { configured: boolean; connected: boolean };
export type DocsStatus = { drive: PartStatus; docs: PartStatus };
/** ok: usable. setup: the operator has not linked a Google client. none: this user has not connected. reconnect: access must be renewed. error: Google could not be reached. */
export type DocsState = "ok" | "setup" | "none" | "reconnect" | "error";
type Failed = { state: Exclude<DocsState, "ok">; part: DocPart };

async function keyFor(userId: string, part: DocPart) {
  const { getConnectionKeyForUser } = await import("@/lib/appUserConnections.server");
  return getConnectionKeyForUser(userId, connectorFor(part));
}

export async function docsStatus(userId: string): Promise<DocsStatus> {
  const [drive, docs] = await Promise.all([keyFor(userId, "drive"), keyFor(userId, "docs")]);
  return { drive: { configured: !!clientKey("drive"), connected: !!drive }, docs: { configured: !!clientKey("docs"), connected: !!docs } };
}

export async function startDocsConnect(userId: string, part: DocPart, returnUrl: string): Promise<{ authorizationUrl: string }> {
  const key = clientKey(part);
  if (!key) throw new Error("This Google connection is not set up for this app yet.");
  const { authorizeAppUserOAuth } = await import("@/integrations/lovable/appUserConnector");
  const { authorizationUrl } = await authorizeAppUserOAuth({
    gatewayBaseUrl: GATEWAY,
    connectorId: connectorFor(part),
    appUserId: userId,
    clientAPIKey: key,
    returnUrl,
    credentialsConfiguration: { scopes: scopesFor(part) },
  });
  return { authorizationUrl };
}

export async function completeDocsConnect(userId: string, code: string): Promise<{ ok: true; part: DocPart }> {
  const { exchangeAppUserOAuthCode } = await import("@/integrations/lovable/appUserConnector");
  const { saveConnectionKeyForUser } = await import("@/lib/appUserConnections.server");
  const { connectionAPIKey, connectorId } = await exchangeAppUserOAuthCode(GATEWAY, code);
  const part = partForConnector(connectorId);
  if (!part) throw new Error("OAuth completion returned the wrong connector");
  await saveConnectionKeyForUser(userId, connectorId, connectionAPIKey);
  return { ok: true, part };
}

/** Removes both of the caller's connections. The local key is cleared even when Google cannot be told. */
export async function disconnectDocs(userId: string): Promise<{ ok: true }> {
  const { deleteConnectionForUser } = await import("@/lib/appUserConnections.server");
  for (const part of ["drive", "docs"] as const) {
    const key = await keyFor(userId, part);
    if (key) {
      const { disconnectAppUser } = await import("@/integrations/lovable/appUserConnector");
      try {
        await disconnectAppUser({ gatewayBaseUrl: GATEWAY, connectionAPIKey: key, connectorId: connectorFor(part) });
      } catch {
        console.error(`[gdocs] gateway disconnect failed for ${part}; clearing the local connection`);
      }
    }
    await deleteConnectionForUser(userId, connectorFor(part));
  }
  return { ok: true };
}

async function call(key: string, part: DocPart, path: string) {
  const { callAsAppUser } = await import("@/integrations/lovable/appUserConnector");
  return callAsAppUser({ gatewayBaseUrl: GATEWAY, connectionAPIKey: key, connectorId: connectorFor(part), path, init: { method: "GET", headers: { "X-Lovable-Required-Scopes": scopesFor(part).join(" ") }, signal: AbortSignal.timeout(12_000) } });
}

/** Classifies a failed reply. A dead or revoked key is forgotten so the user sees "not connected". Logs never hold document text. */
async function failure(userId: string, part: DocPart, res: Response): Promise<Failed> {
  let type = "";
  try {
    type = String(((await res.json()) as { type?: unknown }).type ?? "");
  } catch {
    /* not JSON */
  }
  if (res.status === 401 && type === "unknown_connection_api_key") {
    const { deleteConnectionForUser } = await import("@/lib/appUserConnections.server");
    await deleteConnectionForUser(userId, connectorFor(part));
    return { state: "none", part };
  }
  if (res.status === 401 && type.startsWith("credential_")) return { state: "reconnect", part };
  console.error(`[gdocs] ${part} request failed [${res.status}] ${type.slice(0, 60)}`);
  return { state: "error", part };
}

async function ready(userId: string, part: DocPart): Promise<{ key: string } | Failed> {
  if (!clientKey(part)) return { state: "setup", part };
  const key = await keyFor(userId, part);
  return key ? { key } : { state: "none", part };
}

export type DocSearch = { state: DocsState; part: DocPart | null; results: DocSummary[] };

export async function searchDocs(userId: string, query: string): Promise<DocSearch> {
  const q = cleanDocQuery(query);
  const r = await ready(userId, "drive");
  if (!("key" in r)) return { ...r, results: [] };
  if (!q) return { state: "ok", part: null, results: [] };
  try {
    const params = new URLSearchParams({ q: driveQuery(q), pageSize: String(MAX_DOC_RESULTS), orderBy: "modifiedTime desc", spaces: "drive", fields: "files(id,name,mimeType,modifiedTime,owners(displayName))" });
    const res = await call(r.key, "drive", `/drive/v3/files?${params}`);
    if (!res.ok) return { ...(await failure(userId, "drive", res)), results: [] };
    return { state: "ok", part: null, results: toDocSummaries(((await res.json()) as { files?: DriveFile[] }).files) };
  } catch {
    console.error("[gdocs] drive search did not finish");
    return { state: "error", part: "drive", results: [] };
  }
}

export type DocRead = { state: DocsState; part: DocPart | null; document: DocExcerpt | null };

export async function readDoc(userId: string, id: string): Promise<DocRead> {
  if (!validDocId(id)) return { state: "error", part: "docs", document: null };
  const r = await ready(userId, "docs");
  if (!("key" in r)) return { ...r, document: null };
  try {
    const res = await call(r.key, "docs", `/v1/documents/${id}?fields=${encodeURIComponent("documentId,title,body/content")}`);
    if (!res.ok) return { ...(await failure(userId, "docs", res)), document: null };
    const doc = (await res.json()) as GoogleDoc;
    if (doc.documentId !== id) return { state: "error", part: "docs", document: null };
    return { state: "ok", part: null, document: toDocExcerpt(doc) };
  } catch {
    console.error("[gdocs] document read did not finish");
    return { state: "error", part: "docs", document: null };
  }
}

export { DOC_MIME };
