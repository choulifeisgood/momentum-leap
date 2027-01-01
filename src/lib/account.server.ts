// Account export and deletion rules. The steps take small interfaces so they can be
// tested with fixtures and never touch a real account in a test.

/** Every table that holds a person's own rows, each with `id` and `user_id`. */
export const EXPORT_TABLES = [
  "profiles",
  "strategic_areas",
  "outcomes",
  "tasks",
  "intentions",
  "checkins",
  "recovery_plans",
  "milestones",
  "feedback",
  "agent_actions",
  "conversations",
  "conversation_messages",
  "playbook_entries",
  "context_imports",
  "user_roles",
] as const;
export type AccountTable = (typeof EXPORT_TABLES)[number];

/** Children first, so a failure part-way never leaves rows pointing at something already removed. */
export const DELETE_ORDER: readonly string[] = [
  "conversation_messages",
  "conversations",
  "intentions",
  "tasks",
  "outcomes",
  "strategic_areas",
  "checkins",
  "recovery_plans",
  "milestones",
  "feedback",
  "agent_actions",
  "playbook_entries",
  "context_imports",
  "context_settings",
  "app_user_connections",
  "user_roles",
  "profiles",
];

export const PAGE_SIZE = 500;
type Row = { id: string } & Record<string, unknown>;
export type PageFetcher = (afterId: string | null, size: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>;

/**
 * Reads every row, a page at a time, in id order, continuing after the last id received.
 * It stops only on an empty page, so a server that returns fewer rows than asked for loses nothing.
 * Any failed page fails the whole read: a partial list is never returned.
 */
export async function fetchAllRows(fetchPage: PageFetcher, label: string, size = PAGE_SIZE): Promise<Row[]> {
  const all: Row[] = [];
  let after: string | null = null;
  for (let page = 0; page < 20_000; page++) {
    const { data, error } = await fetchPage(after, size);
    if (error || !data) throw new Error(`Could not read your ${label}. Nothing was exported; try again.`);
    if (data.length === 0) return all;
    const rows = data as Row[];
    const last = rows[rows.length - 1]?.id;
    if (typeof last !== "string" || (after !== null && last <= after)) throw new Error(`Could not read your ${label} in order. Nothing was exported; try again.`);
    all.push(...rows);
    after = last;
  }
  throw new Error(`Your ${label} is too large to export in one file.`);
}

type Query = PromiseLike<{ data: unknown[] | null; error: unknown }> & { gt(column: string, value: string): Query };
export type ExportClient = { from(table: string): { select(columns: string): { eq(column: string, value: string): { order(column: string): { limit(n: number): Query } } } } };

export type AccountExport = {
  format_version: 2;
  exported_at: string;
  user_id: string;
  notes: string[];
  connections: Array<{ connector_id: string; connected_at: string | null }>;
  data: Record<AccountTable, Row[]>;
};

/** Everything the signed-in person saved, read as that person. Message text and earlier replies are copied untouched. */
export async function exportAccount(sb: ExportClient, userId: string, connections: AccountExport["connections"], now = new Date()): Promise<AccountExport> {
  const data = {} as Record<AccountTable, Row[]>;
  for (const t of EXPORT_TABLES) {
    data[t] = await fetchAllRows((after, size) => {
      const q = sb.from(t).select("*").eq("user_id", userId).order("id").limit(size);
      return after ? q.gt("id", after) : q;
    }, t.replace(/_/g, " "));
  }
  return {
    format_version: 2,
    exported_at: now.toISOString(),
    user_id: userId,
    notes: [
      "conversation_messages.content is each message exactly as written or generated.",
      "Earlier replies replaced by Retry are in conversation_messages.meta.revisions, oldest first, exactly as generated.",
      "connections lists which outside accounts are linked. Access keys are never exported.",
      "Rows are in id order, not time order; sort by created_at to read them in sequence.",
    ],
    connections,
    data,
  };
}

export type DeleteOps = {
  /** Outside accounts linked to this person. */
  listConnections(): Promise<string[]>;
  /** Ends this person's access at the provider. Resolves when it is ended or was already gone. */
  revoke(connectorId: string): Promise<void>;
  deleteRows(table: string): Promise<void>;
  deleteUser(): Promise<void>;
};

/**
 * Deletes one account in a fixed order and stops at the first failure with a message that says
 * how far it got. Every step is safe to repeat, so running it again finishes the job.
 */
export async function runAccountDeletion(ops: DeleteOps): Promise<{ ok: true }> {
  let connectors: string[];
  try {
    connectors = await ops.listConnections();
  } catch {
    throw new Error("Your linked accounts could not be checked, so nothing was deleted. Try again.");
  }
  for (const c of connectors) {
    try {
      await ops.revoke(c);
    } catch {
      throw new Error(`Access to your linked ${c.replace(/_/g, " ")} account could not be ended, so nothing was deleted. Try again.`);
    }
  }
  const done: string[] = [];
  for (const table of DELETE_ORDER) {
    try {
      await ops.deleteRows(table);
      done.push(table);
    } catch {
      throw new Error(`Deletion stopped part-way: ${done.length} of ${DELETE_ORDER.length} kinds of data were removed and your sign-in still exists. Press delete again to finish.`);
    }
  }
  try {
    await ops.deleteUser();
  } catch {
    throw new Error("Your data was removed, but your sign-in could not be deleted. Press delete again to finish.");
  }
  return { ok: true };
}
