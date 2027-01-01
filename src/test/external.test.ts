import { beforeEach, describe, expect, it, vi } from "vitest";
import { GMAIL_COMPOSE_SCOPE, GMAIL_READ_SCOPE, accessFromScopes, buildMessage, checkDraft, parseAddresses, rawFor, replyRefFrom, reviewLines, scopesFor } from "@/lib/gmailCompose";
import { changeLines, checkEvent, createBody, eventIdFor, findClashes, mergeGuests, patchBody, toCalendars, toEvent, type EventInput, type RawEvent } from "@/lib/gcal";

type Call = { connectorId: string; path: string; method: string; scopes: string | null; ifMatch: string | null; body: unknown; key: string };
const { keys, scopes, calls, route } = vi.hoisted(() => ({
  keys: new Map<string, string>(),
  scopes: new Map<string, string[]>(),
  calls: [] as Call[],
  route: { handle: (_c: Call): Response => new Response("{}") },
}));
vi.mock("@/lib/appUserConnections.server", () => ({
  getConnectionKeyForUser: async (u: string, c: string) => keys.get(`${u}:${c}`) ?? null,
  getConnectionScopes: async (u: string, c: string) => scopes.get(`${u}:${c}`) ?? null,
  deleteConnectionForUser: async (u: string, c: string) => void keys.delete(`${u}:${c}`),
  saveConnectionKeyForUser: async (u: string, c: string, k: string, s?: string[]) => {
    keys.set(`${u}:${c}`, k);
    if (s) scopes.set(`${u}:${c}`, s);
  },
}));
vi.mock("@/integrations/lovable/appUserConnector", () => ({
  callAsAppUser: async (p: { connectorId: string; path: string; connectionAPIKey: string; init?: RequestInit }) => {
    const h = new Headers(p.init?.headers);
    const c: Call = { connectorId: p.connectorId, path: p.path, method: p.init?.method ?? "GET", scopes: h.get("X-Lovable-Required-Scopes"), ifMatch: h.get("If-Match"), body: typeof p.init?.body === "string" ? JSON.parse(p.init.body) : null, key: p.connectionAPIKey };
    calls.push(c);
    return route.handle(c);
  },
  exchangeAppUserOAuthCode: async () => ({ connectionAPIKey: "k-new", connectorId: "google_mail" }),
  authorizeAppUserOAuth: async (p: { credentialsConfiguration: { scopes: string[] } }) => ({ authorizationUrl: `https://accounts.example/?scope=${p.credentialsConfiguration.scopes.join("+")}`, sessionId: "s" }),
  disconnectAppUser: async () => undefined,
}));

const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const writes = () => calls.filter((c) => c.method !== "GET");
const decodeRaw = (raw: string) => new TextDecoder().decode(Uint8Array.from(atob(raw.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
const draft = { to: "dana@example.com", cc: "", bcc: "", subject: "Term sheet — next step", body: "Hi Dana,\n\nCan we close Friday?\n谢谢 🙂", reply: null };

beforeEach(() => {
  keys.clear();
  scopes.clear();
  calls.length = 0;
  route.handle = () => ok({});
  process.env["GOOGLE_MAIL_APP_USER_CONNECTOR_CLIENT_API_KEY"] = "client";
});

describe("mail permissions and drafts (pure)", () => {
  it("keeps reading and writing as separate permissions", () => {
    expect(scopesFor({ read: true, compose: false })).toEqual([GMAIL_READ_SCOPE]);
    expect(scopesFor({ read: false, compose: true })).toEqual([GMAIL_COMPOSE_SCOPE]);
    expect(accessFromScopes([GMAIL_READ_SCOPE])).toEqual({ read: true, compose: false });
    expect(accessFromScopes(null)).toEqual({ read: false, compose: false });
    expect(scopesFor({ read: true, compose: true }).join(" ")).not.toMatch(/modify|mail\.google\.com|send$/);
  });

  it("accepts plain and named addresses, reports bad ones, drops repeats", () => {
    expect(parseAddresses("Dana Lee <dana@example.com>; sam@example.co.uk, DANA@example.com\nnot-an-address")).toEqual({ ok: ["dana@example.com", "sam@example.co.uk"], bad: ["not-an-address"] });
  });

  it("will not send without a recipient, subject and text, and never lets a subject add headers", () => {
    const empty = checkDraft({ to: "", cc: "", bcc: "", subject: "", body: " " }, true);
    expect(empty.ok).toBe(false);
    expect(checkDraft({ to: "", cc: "", bcc: "", subject: "", body: "" }, false).ok).toBe(true);
    const inj = checkDraft({ ...draft, subject: "Hello\r\nBcc: attacker@example.com" }, true);
    expect(inj.ok && inj.draft.subject).toBe("Hello Bcc: attacker@example.com");
    const msg = inj.ok ? buildMessage(inj.draft, "b1") : "";
    expect(msg.split("\r\n").filter((l) => /^Bcc:/i.test(l))).toEqual([]);
    expect(checkDraft({ ...draft, to: "a@example.com\r\nBcc: x@example.com" }, true).ok).toBe(false);
  });

  it("builds the exact message: recipients, encoded subject, text kept byte for byte, reply headers", () => {
    const c = checkDraft({ ...draft, cc: "cfo@example.com", bcc: "me@example.com", reply: { threadId: "thread123", messageId: "<abc@mail.example>", references: "<old@mail.example>" } }, true);
    if (!c.ok) throw new Error("expected a valid draft");
    const msg = decodeRaw(rawFor(c.draft, "b1"));
    expect(msg).toContain("To: dana@example.com\r\nCc: cfo@example.com\r\nBcc: me@example.com\r\n");
    expect(msg).toMatch(/Subject: =\?UTF-8\?B\?.+\?=/);
    expect(msg).toContain("In-Reply-To: <abc@mail.example>\r\nReferences: <old@mail.example> <abc@mail.example>");
    expect(msg).not.toMatch(/^From:/m);
    const plain = msg.split("--b1")[1]?.split("\r\n\r\n")[1]?.replace(/\r\n/g, "") ?? "";
    expect(decodeRaw(plain)).toBe("Hi Dana,\r\n\r\nCan we close Friday?\r\n谢谢 🙂");
    expect(reviewLines(c.draft).map((l) => l.label)).toEqual(["To", "Cc", "Bcc", "Subject", "Thread"]);
  });

  it("takes reply details only from a message with usable ids", () => {
    const m = { threadId: "thread123", payload: { headers: [{ name: "Message-ID", value: "<abc@mail.example>" }, { name: "From", value: "Dana <dana@example.com>" }, { name: "Subject", value: "Term sheet" }] } };
    expect(replyRefFrom(m)).toMatchObject({ threadId: "thread123", messageId: "<abc@mail.example>", to: "dana@example.com", subject: "Re: Term sheet" });
    expect(replyRefFrom({ threadId: "thread123", payload: { headers: [{ name: "Message-ID", value: "abc\r\nBcc: x@example.com" }] } })).toBeNull();
  });
});

describe("mail drafts and sending (mock provider)", () => {
  const connect = (user: string, s: string[]) => {
    keys.set(`${user}:google_mail`, `key-${user}`);
    scopes.set(`${user}:google_mail`, s);
  };

  it("asks Google only for the permissions chosen, and records them", async () => {
    const { startMailConnect, completeMailConnect, mailStatus } = await import("@/lib/gmail.server");
    expect((await startMailConnect("u1", "https://app/return")).authorizationUrl).toBe(`https://accounts.example/?scope=${GMAIL_READ_SCOPE}`);
    expect((await startMailConnect("u1", "https://app/return", { read: true, compose: true })).authorizationUrl).toContain(GMAIL_COMPOSE_SCOPE);
    await completeMailConnect("u1", "code", { read: true, compose: true });
    expect(await mailStatus("u1")).toEqual({ configured: true, connected: true, read: true, compose: true });
    expect(await mailStatus("u2")).toEqual({ configured: true, connected: false, read: false, compose: false });
  });

  it("read-only connection: no draft is written and Gmail is not called", async () => {
    const { saveMailDraft, sendMailDraft } = await import("@/lib/gmail.server");
    connect("u1", [GMAIL_READ_SCOPE]);
    expect((await saveMailDraft("u1", draft, null, "b")).state).toBe("permission");
    expect((await sendMailDraft("u1", draft, "d1", "b")).state).toBe("permission");
    expect(calls).toEqual([]);
  });

  it("drafts-only connection cannot search or read mail", async () => {
    const { searchMail, readMail } = await import("@/lib/gmail.server");
    connect("u1", [GMAIL_COMPOSE_SCOPE]);
    expect((await searchMail("u1", "term sheet")).state).toBe("reconnect");
    expect((await readMail("u1", "msg123456")).state).toBe("reconnect");
    expect(calls).toEqual([]);
  });

  it("saving writes one draft with the compose permission only, and sends nothing", async () => {
    const { saveMailDraft } = await import("@/lib/gmail.server");
    connect("u1", [GMAIL_COMPOSE_SCOPE]);
    route.handle = () => ok({ id: "draft1" });
    const r = await saveMailDraft("u1", draft, null, "b");
    expect(r).toMatchObject({ state: "ok", draftId: "draft1" });
    expect(calls.map((c) => `${c.method} ${c.path.split("?")[0]}`)).toEqual(["POST /gmail/v1/users/me/drafts"]);
    expect(calls[0]?.scopes).toBe(GMAIL_COMPOSE_SCOPE);
    expect(calls[0]?.key).toBe("key-u1");
    expect(decodeRaw((calls[0]?.body as { message: { raw: string } }).message.raw)).toContain("To: dana@example.com");
    const again = await saveMailDraft("u1", { ...draft, subject: "Edited" }, "draft1", "b");
    expect(again.state).toBe("ok");
    expect(calls[1]?.method).toBe("PUT");
    expect(calls.some((c) => c.path.includes("/send"))).toBe(false);
  });

  it("sending rewrites the draft with the confirmed text first, then sends that one draft", async () => {
    const { sendMailDraft } = await import("@/lib/gmail.server");
    connect("u1", [GMAIL_COMPOSE_SCOPE]);
    route.handle = (c) => ok({ id: c.path.includes("/send") ? "msg1" : "draft1" });
    const r = await sendMailDraft("u1", { ...draft, bcc: "me@example.com" }, "draft1", "b");
    expect(r.state).toBe("ok");
    expect(r.sent).toEqual([{ label: "To", value: "dana@example.com" }, { label: "Bcc", value: "me@example.com" }, { label: "Subject", value: "Term sheet — next step" }]);
    expect(calls.map((c) => `${c.method} ${c.path.split("?")[0]}`)).toEqual(["PUT /gmail/v1/users/me/drafts/draft1", "POST /gmail/v1/users/me/drafts/send"]);
    expect(calls[1]?.body).toEqual({ id: "draft1" });
  });

  it("a draft that was already sent is reported as gone and is not sent again", async () => {
    const { sendMailDraft } = await import("@/lib/gmail.server");
    connect("u1", [GMAIL_COMPOSE_SCOPE]);
    route.handle = () => ok({ error: { code: 404 } }, 404);
    expect((await sendMailDraft("u1", draft, "draft1", "b")).state).toBe("gone");
    expect(calls.some((c) => c.path.includes("/send"))).toBe(false);
  });

  it("reports the real reason: permission withdrawn, refused by Google, unreachable, bad address, other account", async () => {
    const { saveMailDraft, sendMailDraft } = await import("@/lib/gmail.server");
    connect("u1", [GMAIL_COMPOSE_SCOPE]);
    route.handle = () => ok({ type: "credential_scopes_stale" }, 401);
    expect((await saveMailDraft("u1", draft, null, "b")).state).toBe("permission");
    route.handle = () => ok({ error: { status: "PERMISSION_DENIED" } }, 403);
    expect((await saveMailDraft("u1", draft, null, "b")).state).toBe("denied");
    route.handle = () => new Response("upstream", { status: 502 });
    expect((await saveMailDraft("u1", draft, null, "b")).state).toBe("error");
    const before = calls.length;
    const bad = await sendMailDraft("u1", { ...draft, to: "dana@" }, "draft1", "b");
    expect(bad.state).toBe("invalid");
    expect(bad.problems[0]).toContain("To has an address that is not valid");
    expect(calls.length).toBe(before);
    expect((await saveMailDraft("u2", draft, null, "b")).state).toBe("none");
    route.handle = () => ok({ type: "unknown_connection_api_key" }, 401);
    expect((await saveMailDraft("u1", draft, null, "b")).state).toBe("none");
    expect(keys.has("u1:google_mail")).toBe(false);
  });
});

const NY = "America/New_York";
const input = (over: Partial<EventInput> = {}): EventInput => ({ title: "Board prep", startLocal: "2026-03-10T14:00", endLocal: "2026-03-10T15:00", tz: NY, location: "", notes: "", guests: "", repeat: "none", repeatCount: 0, ...over });
const rawEvent = (over: Partial<RawEvent> = {}): RawEvent => ({ id: "ev1", etag: '"e1"', summary: "Board prep", start: { dateTime: "2026-03-10T14:00:00-04:00" }, end: { dateTime: "2026-03-10T15:00:00-04:00" }, ...over });
const CALS = { items: [{ id: "primary@example.com", summary: "Me", primary: true, accessRole: "owner" }, { id: "team@group.calendar.google.com", summary: "Team", accessRole: "reader" }] };

describe("calendar rules (pure)", () => {
  it("lists calendars with what can be changed", () => {
    expect(toCalendars({ items: [...CALS.items, { id: "x", summary: "Hidden", hidden: true }] })).toEqual([
      { id: "primary@example.com", name: "Me", primary: true, canWrite: true },
      { id: "team@group.calendar.google.com", name: "Team", primary: false, canWrite: false },
    ]);
  });

  it("sends wall-clock time with the zone name so daylight saving is Google's rule, not ours", () => {
    // 8 March 2026: clocks in New York jump from 02:00 to 03:00.
    const c = checkEvent(input({ startLocal: "2026-03-08T01:30", endLocal: "2026-03-08T03:30" }));
    if (!c.ok) throw new Error("expected valid");
    expect((c.event.end - c.event.start) / 3_600_000).toBe(1);
    expect(createBody(c.event, null)).toMatchObject({ start: { dateTime: "2026-03-08T01:30:00", timeZone: NY }, end: { dateTime: "2026-03-08T03:30:00", timeZone: NY } });
    const weekly = checkEvent(input({ repeat: "weekly", repeatCount: 6 }));
    expect(weekly.ok && createBody(weekly.event, "abc")).toMatchObject({ id: "abc", recurrence: ["RRULE:FREQ=WEEKLY;COUNT=6"] });
  });

  it("rejects an end before the start, a bad guest and an unknown zone", () => {
    const r = checkEvent(input({ endLocal: "2026-03-10T13:00", guests: "dana@example.com, nope", tz: "Mars/Olympus" }));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.problems.length).toBe(3);
  });

  it("the same confirmed request always maps to the same event id", () => {
    expect(eventIdFor("3F2504E0-4F89-41D3-9A0C-0305E82C3301")).toBe("3f2504e04f8941d39a0c0305e82c3301");
    expect(eventIdFor("not-a-uuid")).toBeNull();
  });

  it("changes only what was edited and keeps every existing guest field", () => {
    const raw = rawEvent({ location: "HQ", attendees: [{ email: "dana@example.com", responseStatus: "accepted", optional: true }, { email: "sam@example.com", responseStatus: "declined" }] });
    const view = toEvent(raw, "primary@example.com", true);
    if (!view) throw new Error("expected event");
    const same = checkEvent(input({ location: "HQ", guests: "dana@example.com, sam@example.com" }));
    expect(same.ok && patchBody(raw, view, same.event)).toEqual({});
    const moved = checkEvent(input({ startLocal: "2026-03-10T16:00", endLocal: "2026-03-10T17:00", location: "HQ", guests: "dana@example.com, new@example.com" }));
    const body = moved.ok ? patchBody(raw, view, moved.event) : {};
    expect(Object.keys(body).sort()).toEqual(["attendees", "end", "start"]);
    expect(body["attendees"]).toEqual([{ email: "dana@example.com", responseStatus: "accepted", optional: true }, { email: "new@example.com" }]);
    expect(mergeGuests(undefined, ["a@example.com"])).toEqual([{ email: "a@example.com" }]);
  });

  it("finds overlaps, ignores all-day events and the event being moved", () => {
    const a = toEvent(rawEvent({ id: "a" }), "c", true);
    const day = toEvent(rawEvent({ id: "d", start: { date: "2026-03-10" }, end: { date: "2026-03-11" } }), "c", true);
    if (!a || !day) throw new Error("expected events");
    const s = Date.parse("2026-03-10T14:30:00-04:00");
    expect(findClashes([a, day], s, s + 3_600_000).map((e) => e.id)).toEqual(["a"]);
    expect(findClashes([a, day], s, s + 3_600_000, "a")).toEqual([]);
    expect(findClashes([a], a.end, a.end + 60_000)).toEqual([]);
  });

  it("the confirmation says exactly what changes and whether guests are emailed", () => {
    const c = checkEvent(input({ guests: "dana@example.com", location: "HQ" }));
    if (!c.ok) throw new Error("expected valid");
    const quiet = changeLines(null, c.event, false);
    expect(quiet[0]).toBe('Create "Board prep"');
    expect(quiet).toContain("Guests: dana@example.com");
    expect(quiet.at(-1)).toBe("Guests will not be emailed. The event still appears on their calendars.");
    expect(changeLines(null, c.event, true).at(-1)).toBe("Google will email the guests about this.");
  });
});

describe("calendar changes (mock provider)", () => {
  const busy = { items: [rawEvent({ id: "other", summary: "Investor call" })] };
  const setup = (events: unknown = { items: [] }) => {
    keys.set("u1:google_calendar", "key-u1");
    route.handle = (c) => {
      if (c.path.includes("/calendarList")) return ok(CALS);
      if (c.method === "GET" && /\/events\?/.test(c.path)) return ok(events);
      if (c.method === "GET") return ok(rawEvent());
      if (c.method === "POST") return ok(rawEvent({ id: (c.body as { id: string }).id }));
      if (c.method === "PATCH") return ok(rawEvent({ etag: '"e2"' }));
      return new Response(null, { status: 204 });
    };
  };
  const create = { calendarId: "primary@example.com", input: input(), requestId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301", notify: false, allowOverlap: false };

  it("not connected, or another person's account: nothing is called", async () => {
    const { createEvent, listEvents } = await import("@/lib/gcal.server");
    expect((await createEvent("u2", create)).state).toBe("none");
    expect((await listEvents("u2", { calendarIds: [], fromMs: 0, toMs: 86_400_000, q: "" })).state).toBe("none");
    expect(calls).toEqual([]);
  });

  it("a clash stops the create until overlap is accepted, and guests are not emailed unless chosen", async () => {
    const { createEvent } = await import("@/lib/gcal.server");
    setup(busy);
    const stopped = await createEvent("u1", create);
    expect(stopped.state).toBe("clash");
    expect(stopped.clashes[0]?.title).toBe("Investor call");
    expect(writes()).toEqual([]);
    const made = await createEvent("u1", { ...create, allowOverlap: true });
    expect(made.state).toBe("ok");
    const post = writes()[0];
    expect(post?.path).toBe("/calendar/v3/calendars/primary%40example.com/events?sendUpdates=none");
    expect(post?.body).toMatchObject({ id: "3f2504e04f8941d39a0c0305e82c3301", summary: "Board prep", start: { timeZone: NY } });
    calls.length = 0;
    await createEvent("u1", { ...create, allowOverlap: true, notify: true });
    expect(writes()[0]?.path).toContain("sendUpdates=all");
  });

  it("the same request sent twice returns the existing event instead of a second one", async () => {
    const { createEvent } = await import("@/lib/gcal.server");
    setup();
    const base = route.handle;
    route.handle = (c) => (c.method === "POST" ? ok({ error: { code: 409 } }, 409) : base(c));
    const r = await createEvent("u1", create);
    expect(r).toMatchObject({ state: "ok", existed: true });
    expect(writes().length).toBe(1);
  });

  it("a view-only or unlisted calendar is refused before any write", async () => {
    const { createEvent } = await import("@/lib/gcal.server");
    setup();
    expect((await createEvent("u1", { ...create, calendarId: "team@group.calendar.google.com" })).state).toBe("denied");
    expect((await createEvent("u1", { ...create, calendarId: "someone-else@example.com" })).state).toBe("gone");
    expect(writes()).toEqual([]);
  });

  it("an event edited elsewhere is not overwritten", async () => {
    const { updateEvent } = await import("@/lib/gcal.server");
    setup();
    const r = await updateEvent("u1", { calendarId: "primary@example.com", eventId: "ev1", etag: '"stale"', input: input({ title: "New title" }), notify: false, allowOverlap: false });
    expect(r.state).toBe("changed");
    expect(writes()).toEqual([]);
  });

  it("an edit sends only the changed field with a conditional header; a refusal at Google is reported", async () => {
    const { updateEvent } = await import("@/lib/gcal.server");
    setup();
    const req = { calendarId: "primary@example.com", eventId: "ev1", etag: '"e1"', input: input({ title: "Board prep v2" }), notify: false, allowOverlap: false };
    expect((await updateEvent("u1", req)).state).toBe("ok");
    const patch = writes()[0];
    expect(patch?.method).toBe("PATCH");
    expect(patch?.ifMatch).toBe('"e1"');
    expect(patch?.body).toEqual({ summary: "Board prep v2" });
    expect(patch?.path).toContain("sendUpdates=none");
    const base = route.handle;
    route.handle = (c) => (c.method === "PATCH" ? ok({}, 412) : base(c));
    expect((await updateEvent("u1", req)).state).toBe("changed");
    route.handle = (c) => (c.method === "PATCH" ? ok({}, 403) : base(c));
    expect((await updateEvent("u1", req)).state).toBe("denied");
  });

  it("moving onto a busy time is stopped; nothing unchanged is written", async () => {
    const { updateEvent } = await import("@/lib/gcal.server");
    setup(busy);
    const moved = await updateEvent("u1", { calendarId: "primary@example.com", eventId: "ev1", etag: '"e1"', input: input({ startLocal: "2026-03-10T14:30", endLocal: "2026-03-10T15:30" }), notify: false, allowOverlap: false });
    expect(moved.state).toBe("clash");
    const same = await updateEvent("u1", { calendarId: "primary@example.com", eventId: "ev1", etag: '"e1"', input: input(), notify: false, allowOverlap: false });
    expect(same).toMatchObject({ state: "ok", existed: true });
    expect(writes()).toEqual([]);
  });

  it("cancels only the chosen occurrence unless the whole series is chosen", async () => {
    const { cancelEvent } = await import("@/lib/gcal.server");
    setup();
    const base = route.handle;
    route.handle = (c) => (c.method === "GET" && c.path.includes("/events/series1") ? ok({ id: "series1", etag: '"s1"' }) : c.method === "GET" && c.path.includes("/events/ev1") ? ok(rawEvent({ recurringEventId: "series1" })) : base(c));
    const one = await cancelEvent("u1", { calendarId: "primary@example.com", eventId: "ev1", etag: '"e1"', series: false, notify: false });
    expect(one.state).toBe("ok");
    expect(writes().map((c) => `${c.method} ${c.path} ${c.ifMatch}`)).toEqual(['DELETE /calendar/v3/calendars/primary%40example.com/events/ev1?sendUpdates=none "e1"']);
    calls.length = 0;
    await cancelEvent("u1", { calendarId: "primary@example.com", eventId: "ev1", etag: '"e1"', series: true, notify: true });
    expect(writes().map((c) => `${c.method} ${c.path} ${c.ifMatch}`)).toEqual(['DELETE /calendar/v3/calendars/primary%40example.com/events/series1?sendUpdates=all "s1"']);
    calls.length = 0;
    const stale = await cancelEvent("u1", { calendarId: "primary@example.com", eventId: "ev1", etag: '"old"', series: false, notify: false });
    expect(stale.state).toBe("changed");
    expect(writes()).toEqual([]);
  });

  it("shows the calendars that answered and names the one that did not", async () => {
    const { listEvents } = await import("@/lib/gcal.server");
    setup(busy);
    const base = route.handle;
    route.handle = (c) => (c.path.includes("team%40group") ? new Response("x", { status: 500 }) : base(c));
    const r = await listEvents("u1", { calendarIds: ["primary@example.com", "team@group.calendar.google.com"], fromMs: Date.parse("2026-03-10T00:00:00Z"), toMs: Date.parse("2026-03-11T00:00:00Z"), q: "investor" });
    expect(r.state).toBe("ok");
    expect(r.events.map((e) => e.title)).toEqual(["Investor call"]);
    expect(r.unavailable).toEqual(["Team"]);
    expect(calls.find((c) => c.path.includes("primary%40example.com/events"))?.path).toContain("q=investor");
  });
});
