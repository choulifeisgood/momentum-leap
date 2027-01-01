import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { PageContainer, PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CalendarDays, Plug, Unplug } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  getCalendarStatus,
  startCalendarConnect,
  disconnectCalendar,
} from "@/lib/calendar.functions";
import { PlannedBlocks } from "@/components/PlannedBlocks";

import { GoogleCalendarPanel } from "@/components/google/GoogleCalendarPanel";

export const Route = createFileRoute("/_authenticated/calendar")({
  head: () => ({
    meta: [
      { title: "Calendar — Silicon AI" },
      { name: "description", content: "Connect your Google Calendar so plans are built around real commitments." },
      { property: "og:title", content: "Calendar — Silicon AI" },
      { property: "og:description", content: "Your real commitments, wired into your execution plan." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CalendarPage,
});

function waitForOAuthCompletion(popup: Window) {
  return new Promise<void>((resolve, reject) => {
    let poll: number | undefined;
    const cleanup = () => {
      window.removeEventListener("message", onMessage);
      if (poll !== undefined) window.clearInterval(poll);
    };
    const onMessage = (event: MessageEvent) => {
      const type = event.data?.type;
      if (
        event.origin !== window.location.origin ||
        event.source !== popup ||
        event.data?.connectorId !== "google_calendar" ||
        (type !== "appUserConnectorOAuthComplete" && type !== "appUserConnectorOAuthFailed")
      )
        return;
      cleanup();
      if (type === "appUserConnectorOAuthComplete") return resolve();
      popup.close();
      reject(new Error("Connection failed."));
    };
    window.addEventListener("message", onMessage);
    poll = window.setInterval(() => {
      if (!popup.closed) return;
      cleanup();
      reject(new Error("Window closed before the connection finished."));
    }, 500);
  });
}

function CalendarPage() {
  const qc = useQueryClient();
  const statusFn = useServerFn(getCalendarStatus);
  const startFn = useServerFn(startCalendarConnect);
  const disconnectFn = useServerFn(disconnectCalendar);
  const [connecting, setConnecting] = useState(false);

  const status = useQuery({
    queryKey: ["calendar-status"],
    queryFn: async () => (await statusFn()) as { connected: boolean },
  });

  async function connect() {
    const popup = window.open("", "lovable-oauth", "width=600,height=720");
    if (!popup) {
      toast.error("Popup blocked. Allow popups and try again.");
      return;
    }
    setConnecting(true);
    try {
      const { authorizationUrl } = (await startFn()) as { authorizationUrl: string };
      const completion = waitForOAuthCompletion(popup);
      popup.location.href = authorizationUrl;
      await completion;
      toast.success("Google Calendar connected.");
      qc.invalidateQueries({ queryKey: ["calendar-status"] });
      qc.invalidateQueries({ queryKey: ["gcal-events"] });
      qc.invalidateQueries({ queryKey: ["gcal-calendars"] });
    } catch (e: any) {
      popup.close();
      toast.error(e?.message ?? "Could not connect.");
    } finally {
      setConnecting(false);
    }
  }

  const disconnect = useMutation({
    mutationFn: async () => await disconnectFn(),
    onSuccess: () => {
      toast.success("Calendar disconnected.");
      qc.invalidateQueries({ queryKey: ["calendar-status"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <PageContainer>
      <PageHeader
        title="Calendar"
        description="Your real Google Calendar. Plans avoid its events, and you can add, move or cancel events here. Each change is shown to you and needs your confirmation."
      />

      <Card>
        <CardContent className="flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <CalendarDays className="h-5 w-5 text-primary" />
            <div>
              <p className="text-sm font-medium">Google Calendar</p>
              <p className="text-xs text-muted-foreground">
                {status.isPending ? "Checking…" : status.data?.connected ? "Connected to your account" : "Not connected"}
              </p>
            </div>
          </div>
          {status.data?.connected ? (
            <Button variant="outline" onClick={() => disconnect.mutate()} disabled={disconnect.isPending}>
              <Unplug className="mr-2 h-4 w-4" /> {disconnect.isPending ? "Disconnecting…" : "Disconnect"}
            </Button>
          ) : (
            <Button onClick={connect} disabled={connecting}>
              <Plug className="mr-2 h-4 w-4" /> {connecting ? "Connecting…" : "Connect Google Calendar"}
            </Button>
          )}
        </CardContent>
      </Card>

      <PlannedBlocks connected={!!status.data?.connected} />

      {status.data?.connected && <GoogleCalendarPanel />}
    </PageContainer>
  );
}
