import { describe, expect, test } from "bun:test";

import { busyFromEvents, choicesKey, describeCalendar, linksKey, overlaps, parseChoices, parseLinks, phoneCalendar, planned, type CalApi, type EventBody, type KV, type RawCalendar, type RawEvent } from "./deviceCalendar";

const cals: RawCalendar[] = [
  { id: "local", title: "My calendar", allowsModifications: true, source: { name: "My calendar", type: "local", isLocalAccount: true } },
  { id: "g", title: "Work", allowsModifications: true, source: { name: "ana@example.com", type: "com.google" } },
  { id: "icloud", title: "Home", allowsModifications: true, source: { name: "iCloud", type: "caldav" } },
  { id: "sam", title: "Samsung Calendar", allowsModifications: true, source: { name: "ana@example.com", type: "com.osp.app.signin" } },
  { id: "hol", title: "Holidays", allowsModifications: false, source: { name: "Other", type: "subscribed" } },
];

function fake(over: Partial<{ granted: boolean; canAskAgain: boolean; events: RawEvent[] }> = {}) {
  const calls: string[] = [];
  const made = new Map<string, { calendarId: string; body: EventBody }>();
  const state = { granted: over.granted ?? true, canAskAgain: over.canAskAgain ?? true, onAsk: true };
  const api: CalApi = {
    permission: async () => (calls.push("permission"), { granted: state.granted, canAskAgain: state.canAskAgain }),
    ask: async () => (calls.push("ask"), (state.granted = state.onAsk), { granted: state.granted, canAskAgain: false }),
    calendars: async () => (calls.push("calendars"), cals),
    events: async (ids) => (calls.push(`events:${ids.join(",")}`), (over.events ?? []).filter((e) => ids.includes(e.calendarId))),
    event: async (id) => (made.has(id) ? { id, calendarId: made.get(id)!.calendarId, startDate: made.get(id)!.body.startDate, endDate: made.get(id)!.body.endDate } : null),
    create: async (calendarId, body) => {
      await new Promise((r) => setTimeout(r, 5));
      const id = `ev${made.size + 1}`;
      made.set(id, { calendarId, body });
      calls.push(`create:${calendarId}`);
      return id;
    },
    update: async (id, body) => (calls.push(`update:${id}`), void made.set(id, { calendarId: made.get(id)!.calendarId, body })),
    remove: async (id) => (calls.push(`remove:${id}`), void made.delete(id)),
  };
  const data = new Map<string, string>();
  const store: KV = { getItem: async (k) => data.get(k) ?? null, setItem: async (k, v) => void data.set(k, v), removeItem: async (k) => void data.delete(k) };
  return { api, store, calls, made, state, data };
}
const forUser = (f: ReturnType<typeof fake>, userId = "u1", api: CalApi | null = f.api) => phoneCalendar({ api, store: f.store, userId, tz: () => "Europe/London" });
const block = { taskId: "t1", title: "Board deck review", startIso: "2027-03-01T09:00:00.000Z", endIso: "2027-03-01T10:30:00.000Z" };
const ready = async (f: ReturnType<typeof fake>, userId = "u1") => {
  const c = forUser(f, userId);
  await c.turnOn();
  await c.saveChoices({ enabled: true, readIds: ["g"], writeId: "g" });
  return c;
};

describe("where a calendar lives", () => {
  test("local, Google, iCloud, Samsung and read-only calendars are told apart", () => {
    expect(describeCalendar(cals[0]!)).toMatchObject({ local: true, writable: true, where: "Kept on this phone only" });
    expect(describeCalendar(cals[1]!)).toMatchObject({ local: false, where: "Synced with Google (ana@example.com)" });
    expect(describeCalendar(cals[2]!).where).toBe("Synced with iCloud");
    expect(describeCalendar(cals[3]!).where).toBe("Synced with Samsung account (ana@example.com)");
    expect(describeCalendar(cals[4]!)).toMatchObject({ writable: false, where: "Read-only · Other" });
  });
});

describe("busy time", () => {
  const events: RawEvent[] = [
    { id: "a", calendarId: "g", startDate: "2027-03-01T09:00:00Z", endDate: "2027-03-01T10:00:00Z" },
    { id: "b", calendarId: "g", startDate: "2027-03-01T09:30:00Z", endDate: "2027-03-01T11:00:00Z" },
    { id: "c", calendarId: "g", startDate: "2027-03-01T00:00:00Z", endDate: "2027-03-02T00:00:00Z", allDay: true },
    { id: "d", calendarId: "g", startDate: "2027-03-01T13:00:00Z", endDate: "2027-03-01T14:00:00Z", availability: "free" },
    { id: "e", calendarId: "g", startDate: "2027-03-01T15:00:00Z", endDate: "2027-03-01T16:00:00Z", status: "canceled" },
    { id: "mine", calendarId: "g", startDate: "2027-03-01T17:00:00Z", endDate: "2027-03-01T18:00:00Z" },
  ];
  test("keeps times only, merges overlaps, skips all-day, free, cancelled and our own blocks", () => {
    const withDetails = events.map((e) => ({ ...e, title: "Secret acquisition call", notes: "term sheet", location: "HQ" }));
    const busy = busyFromEvents(withDetails, new Set(["mine"]));
    expect(busy).toEqual([{ startIso: "2027-03-01T09:00:00.000Z", endIso: "2027-03-01T11:00:00.000Z" }]);
    expect(JSON.stringify(busy)).not.toContain("Secret");
  });
  test("overlap is strict: touching ends do not clash", () => {
    const busy = [{ startIso: "2027-03-01T09:00:00.000Z", endIso: "2027-03-01T11:00:00.000Z" }];
    expect(overlaps(busy, "2027-03-01T11:00:00.000Z", "2027-03-01T12:00:00.000Z")).toHaveLength(0);
    expect(overlaps(busy, "2027-03-01T10:59:00.000Z", "2027-03-01T12:00:00.000Z")).toHaveLength(1);
  });
  test("reads only ticked calendars, and nothing when off", async () => {
    const f = fake({ events });
    const off = forUser(f);
    expect(await off.busy(new Date(0), new Date(1))).toEqual({ state: "off", busy: [] });
    expect(f.calls).toEqual([]);
    const c = await ready(f);
    await c.saveChoices({ enabled: true, readIds: ["local"], writeId: "g" });
    expect((await c.busy(new Date(0), new Date(1))).busy).toEqual([]);
    expect(f.calls).toContain("events:local");
    expect(f.calls.some((x) => x.startsWith("events:g"))).toBe(false);
  });
});

describe("permission", () => {
  test("nothing asks the phone until the person turns it on", async () => {
    const f = fake({ granted: false });
    const c = forUser(f);
    expect(await c.status()).toBe("off");
    expect(await c.calendars()).toEqual([]);
    expect(await c.write(block, { confirmed: true })).toBe("unavailable");
    expect(f.calls).toEqual([]);
  });
  test("turning on asks once; a refusal leaves it off and never marks it on", async () => {
    const f = fake({ granted: false });
    f.state.onAsk = false;
    const c = forUser(f);
    expect(await c.turnOn()).toBe("denied");
    expect(f.calls).toEqual(["permission", "ask"]);
    expect(await c.status()).toBe("off");
    expect((await c.choices()).enabled).toBe(false);
  });
  test("permission taken away later stops reads and writes", async () => {
    const f = fake();
    const c = await ready(f);
    f.state.granted = false;
    f.state.canAskAgain = false;
    expect(await c.status()).toBe("denied");
    expect(await c.write(block, { confirmed: true })).toBe("unavailable");
    expect(f.made.size).toBe(0);
  });
  test("no device calendar (Quick view): unsupported, never on", async () => {
    const f = fake();
    const c = forUser(f, "u1", null);
    expect(await c.status()).toBe("unsupported");
    expect(await c.turnOn()).toBe("unsupported");
    expect((await c.choices()).enabled).toBe(false);
    expect(await c.write(block, { confirmed: true })).toBe("unavailable");
  });
});

describe("writing a block", () => {
  test("needs confirmation", async () => {
    const f = fake();
    const c = await ready(f);
    expect(await c.write(block, { confirmed: false as unknown as true })).toBe("unconfirmed");
    expect(await c.remove("t1", {} as unknown as { confirmed: true })).toBe("unconfirmed");
    expect(f.made.size).toBe(0);
  });
  test("two fast taps and a later tap create one event", async () => {
    const f = fake();
    const c = await ready(f);
    const [a, b] = await Promise.all([c.write(block, { confirmed: true }), c.write(block, { confirmed: true })]);
    expect([a, b]).toEqual(["created", "created"]);
    expect(await c.write(block, { confirmed: true })).toBe("same");
    expect(f.calls.filter((x) => x.startsWith("create"))).toHaveLength(1);
    expect(f.made.get("ev1")?.body).toMatchObject({ title: "Board deck review", timeZone: "Europe/London", notes: "Scheduled in Silicon AI." });
    // A fresh instance (the app restarted) still knows the block.
    expect(await forUser(f).write(block, { confirmed: true })).toBe("same");
    expect(f.made.size).toBe(1);
  });
  test("a moved block updates the same event; one removed in the Calendar app is added again once", async () => {
    const f = fake();
    const c = await ready(f);
    await c.write(block, { confirmed: true });
    expect(await c.write({ ...block, startIso: "2027-03-01T11:00:00.000Z", endIso: "2027-03-01T12:30:00.000Z" }, { confirmed: true })).toBe("updated");
    expect(f.calls).toContain("update:ev1");
    expect(f.made.size).toBe(1);
    f.made.clear();
    expect(await c.write(block, { confirmed: true })).toBe("created");
    expect(f.made.size).toBe(1);
  });
  test("several blocks saved together all keep their link", async () => {
    const f = fake();
    const c = await ready(f);
    await Promise.all(["a", "b", "c"].map((id) => c.write({ ...block, taskId: id }, { confirmed: true })));
    expect(Object.keys(await c.links()).sort()).toEqual(["a", "b", "c"]);
  });
  test("a read-only or missing calendar is refused", async () => {
    const f = fake();
    const c = await ready(f);
    await c.saveChoices({ enabled: true, readIds: [], writeId: "hol" });
    expect(await c.write(block, { confirmed: true })).toBe("no-calendar");
    await c.saveChoices({ enabled: true, readIds: [], writeId: "deleted" });
    expect(await c.write(block, { confirmed: true })).toBe("no-calendar");
    expect(await c.write({ ...block, endIso: block.startIso }, { confirmed: true })).toBe("invalid");
    expect(f.made.size).toBe(0);
  });
  test("changing the chosen calendar moves the block instead of copying it", async () => {
    const f = fake();
    const c = await ready(f);
    await c.write(block, { confirmed: true });
    await c.saveChoices({ enabled: true, readIds: [], writeId: "local" });
    expect(planned((await c.links())["t1"], block, "local")).toBe("update");
    expect(await c.write(block, { confirmed: true })).toBe("updated");
    expect([...f.made.values()].map((m) => m.calendarId)).toEqual(["local"]);
  });
  test("remove deletes only the linked event, once", async () => {
    const f = fake();
    const c = await ready(f);
    await c.write(block, { confirmed: true });
    expect(await c.remove("someone-elses", { confirmed: true })).toBe("none");
    expect(await c.remove("t1", { confirmed: true })).toBe("removed");
    expect(await c.remove("t1", { confirmed: true })).toBe("none");
    expect(f.calls.filter((x) => x.startsWith("remove"))).toEqual(["remove:ev1"]);
  });
});

describe("account boundaries", () => {
  test("a second account on the same phone starts off and cannot see or remove the first one's blocks", async () => {
    const f = fake();
    const first = await ready(f, "u1");
    await first.write(block, { confirmed: true });
    const second = forUser(f, "u2");
    expect(await second.status()).toBe("off");
    expect(await second.links()).toEqual({});
    expect(await second.remove("t1", { confirmed: true })).toBe("none");
    expect(f.made.size).toBe(1);
    expect(choicesKey("u1")).not.toBe(choicesKey("u2"));
    expect(linksKey("u1")).not.toBe(linksKey("u2"));
  });
  test("turning off keeps the blocks listed so they can still be removed", async () => {
    const f = fake();
    const c = await ready(f);
    await c.write(block, { confirmed: true });
    await c.turnOff();
    expect(await c.status()).toBe("off");
    expect(Object.keys(await c.links())).toEqual(["t1"]);
    expect(await c.remove("t1", { confirmed: true })).toBe("removed");
  });
});

describe("stored values", () => {
  test("damaged storage falls back to off and no links", () => {
    expect(parseChoices("{oops")).toEqual({ enabled: false, readIds: [], writeId: null });
    expect(parseChoices(JSON.stringify({ enabled: "yes", readIds: [1, "a"], writeId: 4 }))).toEqual({ enabled: false, readIds: ["a"], writeId: null });
    expect(parseLinks(JSON.stringify({ t: { eventId: "e" }, ok: { calendarId: "c", eventId: "e", startIso: "s", endIso: "e" } }))).toEqual({ ok: { calendarId: "c", eventId: "e", title: "", startIso: "s", endIso: "e" } });
    expect(parseLinks("[]")).toEqual({});
  });
});
