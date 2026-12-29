import AsyncStorage from "@react-native-async-storage/async-storage";

// Messages written on this phone that the backend has not confirmed yet. Kept across restarts so nothing typed is
// lost; the ids are reused on retry, so a message is never stored twice.
export type Pending = { conversationId: string; clientMessageId: string; text: string; at: string };

const key = (userId: string) => `silicon.outbox.${userId}`;

export async function readOutbox(userId: string): Promise<Pending[]> {
  try {
    const raw = await AsyncStorage.getItem(key(userId));
    const list = raw ? (JSON.parse(raw) as Pending[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function addPending(userId: string, p: Pending): Promise<void> {
  const list = (await readOutbox(userId)).filter((x) => x.clientMessageId !== p.clientMessageId);
  await AsyncStorage.setItem(key(userId), JSON.stringify([...list, p]));
}

export async function removePending(userId: string, clientMessageId: string): Promise<void> {
  const list = (await readOutbox(userId)).filter((x) => x.clientMessageId !== clientMessageId);
  await AsyncStorage.setItem(key(userId), JSON.stringify(list));
}

export async function clearOutbox(userId: string): Promise<void> {
  await AsyncStorage.removeItem(key(userId));
}
