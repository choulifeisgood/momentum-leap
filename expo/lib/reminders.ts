import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";

import { getReminders, type GetRemindersOutput } from "./api.gen";
import { defineNotifications, type Planned } from "./os/notifications";
import { planReminders } from "./reminderPlan";
import { deviceTz } from "./time";

export { LEAD_MINUTES, planReminders } from "./reminderPlan";

const PRIVATE_KEY = "silicon.reminders.private";

export const reminders = defineNotifications({
  block: {
    label: "Scheduled work",
    interruption: "active",
    // Shown when the phone hides previews, as on a locked screen.
    hiddenPreview: "Scheduled work is about to start",
    actions: [
      { id: "snooze", title: "Snooze 10 min", snoozeMinutes: 10 },
      { id: "open", title: "Open task", opensApp: true },
    ],
  },
});

type Listener = () => void;
const listeners = new Set<Listener>();
/** Call after anything that changes what is scheduled: a confirmed plan, a finished task, a moved block. */
export function refreshReminders() {
  listeners.forEach((l) => l());
}

export async function readPrivatePreviews(): Promise<boolean> {
  return (await AsyncStorage.getItem(PRIVATE_KEY)) !== "0";
}
export async function writePrivatePreviews(on: boolean) {
  await AsyncStorage.setItem(PRIVATE_KEY, on ? "1" : "0");
  refreshReminders();
}

/** Keeps the phone's pending reminders equal to the account's upcoming blocks. Signed out, the list is empty. */
export function useReminderSync(signedIn: boolean) {
  const [list, setList] = useState<Planned<"block">[]>([]);
  const load = useCallback(async () => {
    if (!signedIn) {
      setList([]);
      return;
    }
    try {
      const [data, privatePreviews] = await Promise.all([getReminders({ tz: deviceTz() }), readPrivatePreviews()]);
      setList(planReminders(data, { privatePreviews, now: Date.now() }));
    } catch {
      // Offline: keep what is already scheduled rather than cancelling it.
    }
  }, [signedIn]);
  useEffect(() => {
    void load();
    listeners.add(load);
    const sub = AppState.addEventListener("change", (s) => s === "active" && void load());
    return () => {
      listeners.delete(load);
      sub.remove();
    };
  }, [load]);
  reminders.useSchedule(list);
}
