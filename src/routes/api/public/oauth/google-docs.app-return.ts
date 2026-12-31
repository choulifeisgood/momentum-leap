// Where Google sends the phone's sign-in sheet back after Drive or Docs consent.
// It forwards only the one-time code to the Silicon AI app's own link scheme;
// the app then finishes the connection with the signed-in account.
import { createFileRoute } from "@tanstack/react-router";
import { partForConnector } from "@/lib/gdocs";
import { APP_SCHEME } from "@/lib/gmail";

export const Route = createFileRoute("/api/public/oauth/google-docs/app-return")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const p = new URL(request.url).searchParams;
        const out = new URLSearchParams();
        const success = partForConnector(p.get("connector_id") ?? "") !== null && p.get("success") === "true";
        const code = (p.get("code") ?? "").slice(0, 2000);
        if (success && code) out.set("code", code);
        else if (success && p.get("offline_access_allowed") === "false") out.set("nokey", "1");
        else out.set("error", "1");
        return new Response(null, { status: 302, headers: { Location: `${APP_SCHEME}://docs-return?${out}`, "Cache-Control": "no-store" } });
      },
    },
  },
});
