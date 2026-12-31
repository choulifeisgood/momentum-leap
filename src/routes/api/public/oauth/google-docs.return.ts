// Where Google sends the browser back after Drive or Docs consent on the website.
// Needs no session and returns no account data: it only hands the one-time
// code to the window that opened it, which finishes the connection signed in.
import { createFileRoute } from "@tanstack/react-router";
import { partForConnector } from "@/lib/gdocs";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const Route = createFileRoute("/api/public/oauth/google-docs/return")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const p = new URL(request.url).searchParams;
        const connector = p.get("connector_id") ?? "";
        const known = partForConnector(connector) !== null;
        const success = known && p.get("success") === "true";
        const code = (p.get("code") ?? "").slice(0, 2000);
        const noKey = p.get("offline_access_allowed") === "false";
        const ok = success && (!!code || noKey);
        const error = ok ? "" : (p.get("error") ?? "Google was not connected.").slice(0, 200);
        const message = { type: ok ? "appUserConnectorOAuthComplete" : "appUserConnectorOAuthFailed", connectorId: known ? connector : "", code: ok && code ? code : null };
        const json = JSON.stringify(message).replace(/</g, "\\u003c");
        const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Connecting Google Docs</title></head>
<body style="font-family:system-ui,sans-serif;padding:24px"><p>${ok ? "Connection finished. You can close this window." : `Google was not connected: ${esc(error)}`}</p>
<script>if(window.opener&&window.opener!==window){window.opener.postMessage(${json},window.location.origin);}window.close();</script></body></html>`;
        return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
      },
    },
  },
});
