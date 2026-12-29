// Where Google sends the phone's sign-in sheet back after Gmail consent.
// It forwards only the one-time code to the Silicon AI app's own link scheme;
// the app then finishes the connection with the signed-in account.
import { createFileRoute } from "@tanstack/react-router";
import { APP_SCHEME } from "@/lib/gmail";

export const Route = createFileRoute("/api/public/oauth/google-mail/app-return")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const p = new URL(request.url).searchParams;
        const out = new URLSearchParams();
        const success = p.get("success") === "true";
        const code = (p.get("code") ?? "").slice(0, 2000);
        if (success && code) out.set("code", code);
        else if (success && p.get("offline_access_allowed") === "false") out.set("nokey", "1");
        else out.set("error", "1");
        return new Response(null, { status: 302, headers: { Location: `${APP_SCHEME}://mail-return?${out}`, "Cache-Control": "no-store" } });
      },
    },
  },
});
