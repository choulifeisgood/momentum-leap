// Browser-only: waits for the Google consent window to report back to the page that opened it.
export function waitForConsent(popup: Window, connectorId: string): Promise<string | null> {
  return new Promise<string | null>((resolve, reject) => {
    let poll: number | undefined = undefined;
    const cleanup = () => {
      window.removeEventListener("message", onMessage);
      if (poll !== undefined) window.clearInterval(poll);
    };
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; connectorId?: unknown; code?: unknown } | null;
      const type = data?.type;
      if (event.origin !== window.location.origin || event.source !== popup || data?.connectorId !== connectorId) return;
      if (type !== "appUserConnectorOAuthComplete" && type !== "appUserConnectorOAuthFailed") return;
      cleanup();
      if (type === "appUserConnectorOAuthComplete") resolve(typeof data?.code === "string" ? data.code : null);
      else reject(new Error("Google did not finish the connection."));
    };
    window.addEventListener("message", onMessage);
    poll = window.setInterval(() => {
      if (!popup.closed) return;
      cleanup();
      reject(new Error("The Google window was closed before finishing."));
    }, 500);
  });
}
