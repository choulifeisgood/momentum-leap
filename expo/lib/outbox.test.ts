import { expect, mock, test } from "bun:test";

const store = new Map<string, string>();
mock.module("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => void store.set(k, v),
    removeItem: async (k: string) => void store.delete(k),
  },
}));
const { addPending, clearOutbox, readOutbox, removePending } = await import("./outbox");
const p = (id: string, text: string) => ({ conversationId: "c1", clientMessageId: id, text, at: "2027-01-01T00:00:00Z" });

test("text that failed to send is kept exactly and never queued twice", async () => {
  store.clear();
  const raw = "  Call the board ✅\n\nsecond line ";
  await addPending("u1", p("m1", raw));
  await addPending("u1", p("m1", raw));
  expect(await readOutbox("u1")).toEqual([p("m1", raw)]);
  await removePending("u1", "m1");
  expect(await readOutbox("u1")).toEqual([]);
});

test("switching accounts never shows or clears another account's unsent text", async () => {
  store.clear();
  await addPending("u1", p("m1", "from the first account"));
  await addPending("u2", p("m2", "from the second account"));
  expect((await readOutbox("u2")).map((x) => x.text)).toEqual(["from the second account"]);
  await clearOutbox("u1");
  expect(await readOutbox("u1")).toEqual([]);
  expect((await readOutbox("u2")).map((x) => x.text)).toEqual(["from the second account"]);
});
