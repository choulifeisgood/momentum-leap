// The phone's own calendar (iOS EventKit, Android Calendar Provider): pure rules plus one orchestrator that
// takes the native API and storage as arguments, so tests never touch a device. Nothing here talks to the server.

export type RawCalendar = {
  id: string;
  title: string;
  color?: string;
  allowsModifications: boolean;
  isPrimary?: boolean;
  ownerAccount?: string;
  source?: { name?: string; type?: string; isLocalAccount?: boolean } | null;
};
export type RawEvent = { id: string; calendarId: string; startDate: string | Date; endDate: string | Date; allDay?: boolean; availability?: string; status?: string };
export type EventBody = { title: string; startDate: Date; endDate: Date; timeZone: string; notes: string };
export type Grant = { granted: boolean; canAskAgain: boolean };

/** The only native calls this feature makes. `ask` is the one call that shows the system permission prompt. */
export interface CalApi {
  permission(): Promise<Grant>;
  ask(): Promise<Grant>;
  calendars(): Promise<RawCalendar[]>;
  events(calendarIds: string[], from: Date, to: Date): Promise<RawEvent[]>;
  event(id: string): Promise<RawEvent | null>;
  create(calendarId: string, body: EventBody): Promise<string>;
  update(id: string, body: EventBody): Promise<void>;
  remove(id: string): Promise<void>;
}
export interface KV {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export type PhoneCalendar = { id: string; title: string; color: string | null; writable: boolean; local: boolean; where: string };
export type Choices = { enabled: boolean; readIds: string[]; writeId: string | null };
export type Busy = { startIso: string; endIso: string };
export type Block = { taskId: string; title: string; startIso: string; endIso: string };
export type Link = { calendarId: string; eventId: string; title: string; startIso: string; endIso: string };
export type Links = Record<string, Link>;
/** unsupported: no device calendar here (Quick view, web). off: not turned on. ask: turned on, permission missing. denied: refused in the phone's settings. */
export type Status = "unsupported" | "off" | "ask" | "denied" | "on";
export type WriteState = "created" | "updated" | "same" | "unconfirmed" | "unavailable" | "no-calendar" | "invalid" | "error";
export type RemoveState = "removed" | "none" | "unconfirmed" | "unavailable" | "error";

export const NOTE = "Scheduled in Silicon AI.";
export const DEFAULT_CHOICES: Choices = { enabled: false, readIds: [], writeId: null };
// Keys carry the account id, so a second person on the same phone never sees or changes the first one's choices or blocks.
export const choicesKey = (userId: string) => `silicon.phoneCalendar.choices.v1.${userId}`;
export const linksKey = (userId: string) => `silicon.phoneCalendar.links.v1.${userId}`;

const str = (v: unknown): v is string => typeof v === "string" && v.length > 0;

export function parseChoices(raw: string | null): Choices {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<Choices>) : null;
    if (!v || typeof v !== "object") return DEFAULT_CHOICES;
    return { enabled: v.enabled === true, readIds: Array.isArray(v.readIds) ? v.readIds.filter(str).slice(0, 100) : [], writeId: str(v.writeId) ? v.writeId : null };
  } catch {
    return DEFAULT_CHOICES;
  }
}

export function parseLinks(raw: string | null): Links {
  try {
    const v = raw ? (JSON.parse(raw) as Record<string, Partial<Link>>) : null;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: Links = {};
    for (const [taskId, l] of Object.entries(v)) {
      if (l && str(l.calendarId) && str(l.eventId) && str(l.startIso) && str(l.endIso)) out[taskId] = { calendarId: l.calendarId, eventId: l.eventId, title: str(l.title) ? l.title : "", startIso: l.startIso, endIso: l.endIso };
    }
    return out;
  } catch {
    return {};
  }
}

/** Says where a calendar lives: only on this phone, or in an account that copies it elsewhere. */
export function describeCalendar(c: RawCalendar): PhoneCalendar {
  const type = (c.source?.type ?? "").toLowerCase();
  const name = (c.source?.name ?? c.ownerAccount ?? "").trim();
  const local = c.source?.isLocalAccount === true || type === "local";
  const readOnlyKind = type === "birthdays" || type === "subscribed";
  const account = /google/.test(type) || /@gmail\.com$/i.test(name) ? "Google" : /samsung|osp\.app/.test(type) ? "Samsung account" : /icloud/i.test(name) ? "iCloud" : type === "exchange" || /exchange|outlook|office/.test(type) ? "Exchange" : "";
  const shown = account && name && name.toLowerCase() !== account.toLowerCase() ? `${account} (${name})` : account || name || "an account on this phone";
  return {
    id: c.id,
    title: c.title.trim() || "Untitled calendar",
    color: c.color ?? null,
    writable: c.allowsModifications === true && !readOnlyKind,
    local,
    where: local ? "Kept on this phone only" : readOnlyKind ? `Read-only · ${shown}` : `Synced with ${shown}`,
  };
}

export const describeCalendars = (raw: RawCalendar[]): PhoneCalendar[] => raw.map(describeCalendar).sort((a, b) => a.where.localeCompare(b.where) || a.title.localeCompare(b.title));

const ms = (d: string | Date) => (typeof d === "string" ? Date.parse(d) : d.getTime());

/** Times only: titles, places, guests and notes are dropped here and never leave this function. */
export function busyFromEvents(events: RawEvent[], ownEventIds: Set<string> = new Set()): Busy[] {
  const spans = events
    .filter((e) => !e.allDay && e.availability !== "free" && e.status !== "canceled" && !ownEventIds.has(e.id))
    .map((e) => [ms(e.startDate), ms(e.endDate)] as const)
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s)
    .sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [s, e] of spans) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  return merged.map(([s, e]) => ({ startIso: new Date(s).toISOString(), endIso: new Date(e).toISOString() }));
}

export const overlaps = (busy: Busy[], startIso: string, endIso: string): Busy[] => busy.filter((b) => Date.parse(b.startIso) < Date.parse(endIso) && Date.parse(b.endIso) > Date.parse(startIso));

export const validBlock = (b: Block): boolean => b.title.trim().length > 0 && Number.isFinite(Date.parse(b.startIso)) && Date.parse(b.endIso) > Date.parse(b.startIso);

export const eventBody = (b: Block, tz: string): EventBody => ({ title: b.title.trim().slice(0, 200), startDate: new Date(b.startIso), endDate: new Date(b.endIso), timeZone: tz, notes: NOTE });

/** What a confirmed tap would do to one block, decided from the stored link alone. */
export function planned(link: Link | undefined, b: Block, writeId: string | null): "add" | "update" | "same" {
  if (!link) return "add";
  return link.calendarId === writeId && link.title === b.title.trim().slice(0, 200) && Date.parse(link.startIso) === Date.parse(b.startIso) && Date.parse(link.endIso) === Date.parse(b.endIso) ? "same" : "update";
}

export const STATUS_TEXT: Record<Status, string> = {
  unsupported: "The phone calendar works only in the installed Silicon AI app on iPhone or Android. Nothing is connected here.",
  off: "Off. Silicon AI has not asked for your phone calendar.",
  ask: "Calendar access is no longer allowed for Silicon AI, so nothing is read or added.",
  denied: "Calendar access is turned off for Silicon AI in the phone's settings, so nothing is read or added.",
  on: "On for this phone and this account.",
};

export const WRITE_TEXT: Record<WriteState, string> = {
  created: "Added to your phone calendar.",
  updated: "Updated in your phone calendar.",
  same: "Already in your phone calendar. Nothing was added twice.",
  unconfirmed: "Nothing was added: the change was not confirmed.",
  unavailable: "The phone calendar is not available right now. Nothing was added.",
  "no-calendar": "The calendar you chose is gone or can no longer be changed. Choose another one. Nothing was added.",
  invalid: "This block has no start and end time yet, so it cannot go in a calendar.",
  error: "The phone's calendar did not accept the change. Nothing was added.",
};

type Deps = { api: CalApi | null; store: KV; userId: string; tz: () => string };

/** One person's phone-calendar access on this device. */
export function phoneCalendar({ api, store, userId, tz }: Deps) {
  const inFlight = new Map<string, Promise<WriteState>>();
  // Link saves run one after another, so two blocks saved close together never lose each other's entry.
  let queue: Promise<unknown> = Promise.resolve();
  const editLinks = (change: (l: Links) => void): Promise<void> => {
    const next = queue.then(async () => {
      const links = parseLinks(await store.getItem(linksKey(userId)));
      change(links);
      await store.setItem(linksKey(userId), JSON.stringify(links));
    });
    queue = next.catch(() => {});
    return next;
  };

  const choices = async (): Promise<Choices> => parseChoices(await store.getItem(choicesKey(userId)));
  const saveChoices = async (c: Choices) => {
    await store.setItem(choicesKey(userId), JSON.stringify(c));
    return c;
  };
  const links = async (): Promise<Links> => parseLinks(await store.getItem(linksKey(userId)));

  /** Never shows a prompt. The phone is asked about permission only once the person has turned this on. */
  const status = async (): Promise<Status> => {
    if (!api) return "unsupported";
    const c = await choices();
    if (!c.enabled) return "off";
    try {
      const p = await api.permission();
      return p.granted ? "on" : p.canAskAgain ? "ask" : "denied";
    } catch {
      return "denied";
    }
  };

  /** The person's own tap: the only path to the system permission prompt. */
  const turnOn = async (): Promise<Status> => {
    if (!api) return "unsupported";
    let p: Grant;
    try {
      p = await api.permission();
      if (!p.granted && p.canAskAgain) p = await api.ask();
    } catch {
      return "denied";
    }
    if (!p.granted) return p.canAskAgain ? "ask" : "denied";
    await saveChoices({ ...(await choices()), enabled: true });
    return "on";
  };

  /** Stops reading and adding. Blocks already in the phone calendar stay there and stay listed for removal. */
  const turnOff = async () => saveChoices({ ...DEFAULT_CHOICES });

  const calendars = async (): Promise<PhoneCalendar[]> => ((await status()) === "on" && api ? describeCalendars(await api.calendars()) : []);

  /** Busy times from the calendars the person ticked, read on the phone and returned to the screen only. */
  const busy = async (from: Date, to: Date): Promise<{ state: "ok" | "off" | "error"; busy: Busy[] }> => {
    if ((await status()) !== "on" || !api) return { state: "off", busy: [] };
    const c = await choices();
    if (c.readIds.length === 0) return { state: "off", busy: [] };
    try {
      const present = new Set((await api.calendars()).map((x) => x.id));
      const ids = c.readIds.filter((id) => present.has(id));
      if (ids.length === 0) return { state: "off", busy: [] };
      const own = new Set(Object.values(await links()).map((l) => l.eventId));
      return { state: "ok", busy: busyFromEvents(await api.events(ids, from, to), own) };
    } catch {
      return { state: "error", busy: [] };
    }
  };

  const doWrite = async (b: Block): Promise<WriteState> => {
    if (!validBlock(b)) return "invalid";
    if ((await status()) !== "on" || !api) return "unavailable";
    const { writeId } = await choices();
    try {
      const target = writeId ? describeCalendars(await api.calendars()).find((c) => c.id === writeId) : undefined;
      if (!writeId || !target?.writable) return "no-calendar";
      const link = (await links())[b.taskId];
      const body = eventBody(b, tz());
      const save = (eventId: string) => editLinks((l) => void (l[b.taskId] = { calendarId: writeId, eventId, title: body.title, startIso: b.startIso, endIso: b.endIso }));
      if (link) {
        const existing = await api.event(link.eventId).catch(() => null);
        if (existing && link.calendarId === writeId) {
          if (planned(link, b, writeId) === "same") return "same";
          await api.update(link.eventId, body);
          await save(link.eventId);
          return "updated";
        }
        // Chosen calendar changed: the block moves, so the old copy goes once the new one exists.
        const id = await api.create(writeId, body);
        await save(id);
        if (existing) await api.remove(link.eventId).catch(() => {});
        return existing ? "updated" : "created";
      }
      const id = await api.create(writeId, body);
      await save(id);
      return "created";
    } catch {
      return "error";
    }
  };

  /** Adds or updates one reviewed block. A second tap while the first is running gets the first one's answer. */
  const write = (b: Block, opts: { confirmed: true }): Promise<WriteState> => {
    if (opts?.confirmed !== true) return Promise.resolve("unconfirmed");
    const running = inFlight.get(b.taskId);
    if (running) return running;
    const p = doWrite(b).finally(() => inFlight.delete(b.taskId));
    inFlight.set(b.taskId, p);
    return p;
  };

  /** Removes only an event this account added from this phone; any other event is out of reach. */
  const remove = async (taskId: string, opts: { confirmed: true }): Promise<RemoveState> => {
    if (opts?.confirmed !== true) return "unconfirmed";
    const link = (await links())[taskId];
    if (!link) return "none";
    if (!api) return "unavailable";
    try {
      const p = await api.permission();
      if (!p.granted) return "unavailable";
      const existing = await api.event(link.eventId).catch(() => null);
      if (existing) await api.remove(link.eventId);
      await editLinks((l) => void delete l[taskId]);
      return "removed";
    } catch {
      return "error";
    }
  };

  return { status, turnOn, turnOff, choices, saveChoices, calendars, busy, links, write, remove };
}

export type PhoneCalendarAccess = ReturnType<typeof phoneCalendar>;
