// Small helpers for the calendar screens. The server words times and confirmations; these only shape typed fields.
export const splitLocal = (local: string): { date: string; time: string } => ({ date: local.slice(0, 10), time: local.slice(11, 16) });

/** "YYYY-MM-DDTHH:mm" from typed date and time, or null when either is not in that form. */
export function joinLocal(date: string, time: string): string | null {
  const d = date.trim();
  const t = time.trim().replace(/^(\d):/, "0$1:");
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? `${d}T${t}` : null;
}

export const CAL_STATE_TEXT: Record<string, string> = {
  none: "Google Calendar is not connected for your account. Nothing was changed.",
  reconnect: "Your Google Calendar access needs to be renewed on the website. Nothing was changed.",
  denied: "Google does not let your account change this. Nothing was changed.",
  changed: "This event was changed somewhere else after you opened it. Go back, reload and check it. Nothing was changed.",
  gone: "This event no longer exists in Google Calendar. Nothing was changed.",
  invalid: "Google Calendar did not accept the details. Nothing was changed.",
  error: "Google Calendar could not be reached. Nothing was changed.",
};
