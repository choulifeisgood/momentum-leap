// lovable-skill: expo-backend-api@14. Generated from src/routes/api/public/ by `bun run gen:api`; do not edit.
import { api, setTokenProvider } from "./lovable-api";
import { getAccessToken } from "./api-auth";

export { ApiError } from "./lovable-api";

setTokenProvider(getAccessToken);

// An enum value in a response that this build was not generated with reaches screens as this literal.
export const UNKNOWN_ENUM_VALUE = "__unknown__";

interface EnumShape {
  enum?: unknown[];
  props?: Record<string, EnumShape>;
  items?: EnumShape;
  anyOf?: Record<string, EnumShape>;
}

function _knownEnums(value: unknown, shape: EnumShape): unknown {
  if (shape.enum) return shape.enum.includes(value) ? value : UNKNOWN_ENUM_VALUE;
  if (shape.anyOf) {
    const branch = shape.anyOf[value === null ? "null" : Array.isArray(value) ? "array" : typeof value];
    return branch ? _knownEnums(value, branch) : value;
  }
  if (Array.isArray(value)) {
    const items = shape.items;
    return items ? value.map((item) => _knownEnums(item, items)) : value;
  }
  if (value !== null && typeof value === "object" && shape.props) {
    const record = value as Record<string, unknown>;
    for (const [key, prop] of Object.entries(shape.props)) {
      if (Object.prototype.hasOwnProperty.call(record, key)) record[key] = _knownEnums(record[key], prop);
    }
  }
  return value;
}

export interface CompleteDocsConnectInput {
  code: string;
}
export interface CompleteDocsConnectOutput {
  ok: boolean;
  part: "drive" | "docs" | "__unknown__";
}
/** Finishes the caller's Drive or Docs connection with the one-time code from consent. */
export function completeDocsConnect(input: CompleteDocsConnectInput): Promise<CompleteDocsConnectOutput> {
  return api.put<CompleteDocsConnectOutput>(`/api/public/docs`, input).then((data) => _knownEnums(data, {"props":{"part":{"enum":["drive","docs"]}}}) as CompleteDocsConnectOutput);
}

export interface CompleteMailConnectInput {
  code: string;
}
export interface CompleteMailConnectOutput {
  ok: boolean;
}
/** Finishes the caller's Gmail connection with the one-time code from consent. */
export function completeMailConnect(input: CompleteMailConnectInput): Promise<CompleteMailConnectOutput> {
  return api.put<CompleteMailConnectOutput>(`/api/public/mail/connect`, input);
}

export interface ConfirmChatProposalInput {
  messageId: string;
  proposalId: string;
  tz: string;
  title: string;
  minutes?: number;
  startLocal?: string | null;
  date?: string;
  deadline?: string | null;
}
export interface ConfirmChatProposalOutput {
  ok: boolean;
  proposal: {
    id: string;
    type: string;
    title: string;
    why?: string;
    minutes?: number;
    start?: string | null;
    date?: string;
    deadline?: string;
    successMetric?: string;
    note?: string;
    status: string;
    savedId?: string;
  } | null;
  calendarUnchecked: boolean;
  message: string | null;
  suggestionLocal: string | null;
}
/** The only way chat saves a goal or task: the person reviewed the card and confirmed it. */
export function confirmChatProposal(input: ConfirmChatProposalInput): Promise<ConfirmChatProposalOutput> {
  return api.post<ConfirmChatProposalOutput>(`/api/public/proposals/confirm`, input);
}

export interface ConfirmPlanInput {
  batchId: string;
  tz: string;
  goalId: string | null;
  /**
   * @minItems 1
   * @maxItems 30
   */
  items: {
    key: string;
    title: string;
    minutes: number;
    startIso: string;
    kind: string;
  }[];
}
export interface ConfirmPlanOutput {
  saved: {
    key: string;
    taskId: string;
    title: string;
    startIso: string;
    endIso: string;
  }[];
  rejected: {
    key: string;
    title: string;
    reason: string;
  }[];
  repeated: boolean;
  calendarUnchecked: boolean;
}
/** Saves a reviewed day plan in one batch after checking availability again. The batch id makes a retry safe. */
export function confirmPlan(input: ConfirmPlanInput): Promise<ConfirmPlanOutput> {
  return api.post<ConfirmPlanOutput>(`/api/public/plan/confirm`, input);
}

export interface DeleteChatInput {
  id: string;
}
export interface DeleteChatOutput {
  ok: boolean;
}
export function deleteChat(input: DeleteChatInput): Promise<DeleteChatOutput> {
  const { id, ...rest } = input;
  return api.delete<DeleteChatOutput>(`/api/public/chats/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface DisconnectDocsOutput {
  ok: boolean;
}
/** Removes the caller's own Drive and Docs connections. */
export function disconnectDocs(): Promise<DisconnectDocsOutput> {
  return api.delete<DisconnectDocsOutput>(`/api/public/docs`);
}

export interface DisconnectMailOutput {
  ok: boolean;
}
/** Removes the caller's own Gmail connection. */
export function disconnectMail(): Promise<DisconnectMailOutput> {
  return api.delete<DisconnectMailOutput>(`/api/public/mail`);
}

export interface DismissChatProposalInput {
  messageId: string;
  proposalId: string;
}
export interface DismissChatProposalOutput {
  ok: boolean;
}
export function dismissChatProposal(input: DismissChatProposalInput): Promise<DismissChatProposalOutput> {
  return api.post<DismissChatProposalOutput>(`/api/public/proposals/dismiss`, input);
}

export interface GetAiAccessInput {
  [k: string]: never | undefined;
}
export interface GetAiAccessOutput {
  state: string;
  available: boolean;
  reason: string | null;
  optedIn: boolean;
}
/** Whether the language model is in use for this person, and which condition keeps it off. */
export function getAiAccess(input: GetAiAccessInput = {}): Promise<GetAiAccessOutput> {
  return api.get<GetAiAccessOutput>(`/api/public/ai-access` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface GetChatInput {
  id: string;
  before?: string;
  beforeId?: string;
}
export interface GetChatOutput {
  chat: {
    id: string;
    title: string;
    pinned: boolean;
    lastMessageAt: string;
  };
  messages: {
    id: string;
    role: string;
    content: string;
    proposals: {
      id: string;
      type: string;
      title: string;
      why?: string;
      minutes?: number;
      start?: string | null;
      date?: string;
      deadline?: string;
      successMetric?: string;
      note?: string;
      status: string;
      savedId?: string;
    }[];
    citations: {
      id: string;
      title: string;
      excerpt: string;
      starter: boolean;
      founder: boolean;
      release: number | null;
    }[];
    mode: string | null;
    createdAt: string;
    revisions: number;
    retryLimitReached: boolean;
  }[];
  hasMore: boolean;
  nextCursor: {
    before: string;
    beforeId: string;
  } | null;
}
/** One conversation with its newest messages, oldest first. Pass the returned nextCursor (`before` and `beforeId`) to read the page before it; messages written at the same instant are never skipped. */
export function getChat(input: GetChatInput): Promise<GetChatOutput> {
  const { id, ...rest } = input;
  return api.get<GetChatOutput>(`/api/public/chats/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetDocsStatusOutput {
  drive: {
    configured: boolean;
    connected: boolean;
  };
  docs: {
    configured: boolean;
    connected: boolean;
  };
}
/** Whether Drive search and Docs reading are set up for this app and whether the caller has connected each with their own account. */
export function getDocsStatus(): Promise<GetDocsStatusOutput> {
  return api.get<GetDocsStatusOutput>(`/api/public/docs`);
}

export interface GetHomeInput {
  tz: string;
}
export interface GetHomeOutput {
  name: string | null;
  aiAvailable: boolean;
  aiReason: string | null;
  aiState: string;
  calendarConnected: boolean;
  missedCount: number;
  next: {
    kind: string;
    title: string;
    time: string | null;
    minutes: number | null;
  } | null;
}
/** What the chat needs to know before the first message: the next commitment and whether the model is in use. */
export function getHome(input: GetHomeInput): Promise<GetHomeOutput> {
  return api.get<GetHomeOutput>(`/api/public/home` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface GetMailStatusOutput {
  configured: boolean;
  connected: boolean;
}
/** Whether Gmail is set up for this app and whether the caller has connected their own account. */
export function getMailStatus(): Promise<GetMailStatusOutput> {
  return api.get<GetMailStatusOutput>(`/api/public/mail`);
}

export interface GetRemindersInput {
  tz: string;
}
export interface GetRemindersOutput {
  settings: {
    enabled: boolean;
    quietStart: string;
    quietEnd: string;
    snoozedUntil: string | null;
  };
  items: {
    taskId: string;
    title: string;
    start: string;
    technique: {
      title: string;
      line: string;
      source: string;
    } | null;
  }[];
}
/** Reminder preferences and the next timed blocks, each with one short technique. The phone schedules them locally. */
export function getReminders(input: GetRemindersInput): Promise<GetRemindersOutput> {
  return api.get<GetRemindersOutput>(`/api/public/reminders` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface GetReplyVersionsInput {
  id: string;
}
export interface GetReplyVersionsOutput {
  earlier: {
    content: string;
    mode: string | null;
    writtenAt: string | null;
  }[];
  currentAt: string | null;
}
/** Earlier answers kept for one reply of the signed-in person, oldest first. Text only: no cards or actions. */
export function getReplyVersions(input: GetReplyVersionsInput): Promise<GetReplyVersionsOutput> {
  return api.get<GetReplyVersionsOutput>(`/api/public/chat-versions` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface GetTaskInput {
  id: string;
}
export interface GetTaskOutput {
  id: string;
  title: string;
  status: string;
  kind: string | null;
  minutes: number | null;
  start: string | null;
  end: string | null;
  day: string | null;
  goalId: string | null;
  goalTitle: string | null;
  startedAt: string | null;
  spentMinutes: number;
  onGoogle: boolean;
}
export function getTask(input: GetTaskInput): Promise<GetTaskOutput> {
  const { id, ...rest } = input;
  return api.get<GetTaskOutput>(`/api/public/tasks/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetTeachAccessInput {
  [k: string]: never | undefined;
}
export interface GetTeachAccessOutput {
  editor: boolean;
}
/** Whether the signed-in person is the founder or an authorised editor. Returns no teaching content. */
export function getTeachAccess(input: GetTeachAccessInput = {}): Promise<GetTeachAccessOutput> {
  return api.get<GetTeachAccessOutput>(`/api/public/teach` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListChatsInput {
  q?: string;
  offset?: string;
}
export interface ListChatsOutput {
  chats: {
    id: string;
    title: string;
    pinned: boolean;
    lastMessageAt: string;
  }[];
  hasMore: boolean;
}
/** The caller's conversations, pinned then newest first, a page at a time: pass offset to read further back. q searches titles and the exact message text. */
export function listChats(input: ListChatsInput = {}): Promise<ListChatsOutput> {
  return api.get<ListChatsOutput>(`/api/public/chats` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface ListGoalsOutput {
  goals: {
    id: string;
    title: string;
    status: string;
    deadline: string | null;
    successMetric: string | null;
    openTasks: number;
    doneTasks: number;
  }[];
}
/** The caller's goals with how much of their work is done. */
export function listGoals(): Promise<ListGoalsOutput> {
  return api.get<ListGoalsOutput>(`/api/public/goals`);
}

export interface ListTasksInput {
  day: string;
}
export interface ListTasksOutput {
  tasks: {
    id: string;
    title: string;
    status: string;
    kind: string | null;
    minutes: number | null;
    start: string | null;
    end: string | null;
    day: string | null;
    goalId: string | null;
    goalTitle: string | null;
    startedAt: string | null;
    spentMinutes: number;
    onGoogle: boolean;
  }[];
}
/** The caller's work for one local day, timed blocks first. */
export function listTasks(input: ListTasksInput): Promise<ListTasksOutput> {
  return api.get<ListTasksOutput>(`/api/public/tasks` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface PreviewMissedInput {
  tz: string;
}
export interface PreviewMissedOutput {
  calendarConnected: boolean;
  calendarUnchecked: boolean;
  items: {
    taskId: string;
    title: string;
    minutes: number;
    oldLabel: string;
    newStartIso: string | null;
    newLabel: string | null;
  }[];
}
/** Missed work with the next free slot for each. Moves nothing. */
export function previewMissed(input: PreviewMissedInput): Promise<PreviewMissedOutput> {
  return api.get<PreviewMissedOutput>(`/api/public/missed` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface PreviewPlanInput {
  text: string;
  date: string;
  tz: string;
}
export interface PreviewPlanOutput {
  date: string;
  tz: string;
  workStart: string;
  workEnd: string;
  items: {
    key: string;
    title: string;
    kind: string;
    minutes: number;
    priority: number;
    fixed: boolean;
    deadline: string | null;
    startIso: string | null;
    endIso: string | null;
    label: string | null;
    status: string;
    reason: string | null;
  }[];
  calendarConnected: boolean;
  calendarUnchecked: boolean;
  calendarEvents: number;
  goals: {
    id: string;
    title: string;
  }[];
}
/** Read-only: places several tasks against real busy time. Saves nothing. */
export function previewPlan(input: PreviewPlanInput): Promise<PreviewPlanOutput> {
  return api.post<PreviewPlanOutput>(`/api/public/plan/preview`, input);
}

export interface ReadDocInput {
  id: string;
}
export interface ReadDocOutput {
  state: "ok" | "setup" | "none" | "reconnect" | "error" | "__unknown__";
  part: "drive" | "docs" | "__unknown__" | null;
  document: {
    id: string;
    title: string;
    modified: string;
    owner: string;
    link: string;
    excerpt: string;
    truncated: boolean;
  } | null;
}
/** The text of one Google Doc the caller chose, bounded, for review before anything is used. */
export function readDoc(input: ReadDocInput): Promise<ReadDocOutput> {
  return api.put<ReadDocOutput>(`/api/public/docs/search`, input).then((data) => _knownEnums(data, {"props":{"state":{"enum":["ok","setup","none","reconnect","error"]},"part":{"anyOf":{"string":{"enum":["drive","docs"]}}}}}) as ReadDocOutput);
}

export interface ReadMailMessageInput {
  id: string;
}
export interface ReadMailMessageOutput {
  state: "ok" | "setup" | "none" | "reconnect" | "error" | "__unknown__";
  message: {
    id: string;
    from: string;
    subject: string;
    date: string;
    snippet: string;
    excerpt: string;
    truncated: boolean;
  } | null;
}
/** The text of one message the caller chose, bounded, for review before anything is used. */
export function readMailMessage(input: ReadMailMessageInput): Promise<ReadMailMessageOutput> {
  return api.put<ReadMailMessageOutput>(`/api/public/mail/search`, input).then((data) => _knownEnums(data, {"props":{"state":{"enum":["ok","setup","none","reconnect","error"]}}}) as ReadMailMessageOutput);
}

export interface RescheduleMissedInput {
  tz: string;
  /**
   * @minItems 1
   * @maxItems 20
   */
  items: {
    taskId: string;
    startIso: string;
  }[];
}
export interface RescheduleMissedOutput {
  moved: number;
  skipped: number;
}
/** Moves the missed tasks the person approved, checking each slot again. */
export function rescheduleMissed(input: RescheduleMissedInput): Promise<RescheduleMissedOutput> {
  return api.post<RescheduleMissedOutput>(`/api/public/missed`, input);
}

export interface SaveTeachDraftInput {
  body: string;
  example?: string;
}
export interface SaveTeachDraftOutput {
  id: string;
}
/** Founder or editor only: saves a plain-English note as a draft. Drafts reach chat only after Apply update on the website. */
export function saveTeachDraft(input: SaveTeachDraftInput): Promise<SaveTeachDraftOutput> {
  return api.post<SaveTeachDraftOutput>(`/api/public/teach`, input);
}

export interface SearchDocsInput {
  query: string;
}
export interface SearchDocsOutput {
  state: "ok" | "setup" | "none" | "reconnect" | "error" | "__unknown__";
  part: "drive" | "docs" | "__unknown__" | null;
  results: {
    id: string;
    title: string;
    modified: string;
    owner: string;
    link: string;
  }[];
}
/** A name search the caller typed, in their own Drive, for Google Docs only. Returns at most five documents with title, owner and date. */
export function searchDocs(input: SearchDocsInput): Promise<SearchDocsOutput> {
  return api.post<SearchDocsOutput>(`/api/public/docs/search`, input).then((data) => _knownEnums(data, {"props":{"state":{"enum":["ok","setup","none","reconnect","error"]},"part":{"anyOf":{"string":{"enum":["drive","docs"]}}}}}) as SearchDocsOutput);
}

export interface SearchMailInput {
  query: string;
}
export interface SearchMailOutput {
  state: "ok" | "setup" | "none" | "reconnect" | "error" | "__unknown__";
  results: {
    id: string;
    from: string;
    subject: string;
    date: string;
    snippet: string;
  }[];
}
/** A search the caller typed, in their own Gmail. Returns at most five messages with sender, subject and date only. */
export function searchMail(input: SearchMailInput): Promise<SearchMailOutput> {
  return api.post<SearchMailOutput>(`/api/public/mail/search`, input).then((data) => _knownEnums(data, {"props":{"state":{"enum":["ok","setup","none","reconnect","error"]}}}) as SearchMailOutput);
}

export interface SendChatMessageInput {
  conversationId: string;
  clientMessageId: string;
  message: string;
  tz: string;
  replaceMessageId?: string;
}
export interface SendChatMessageOutput {
  conversationId: string;
  title: string;
  message: {
    id: string;
    role: string;
    content: string;
    proposals: {
      id: string;
      type: string;
      title: string;
      why?: string;
      minutes?: number;
      start?: string | null;
      date?: string;
      deadline?: string;
      successMetric?: string;
      note?: string;
      status: string;
      savedId?: string;
    }[];
    citations: {
      id: string;
      title: string;
      excerpt: string;
      starter: boolean;
      founder: boolean;
      release: number | null;
    }[];
    mode: string | null;
    createdAt: string;
    revisions: number;
    retryLimitReached: boolean;
  };
}
/** Stores the message exactly as written and returns the reply. Ids come from the phone, so a retry never duplicates. */
export function sendChatMessage(input: SendChatMessageInput): Promise<SendChatMessageOutput> {
  return api.post<SendChatMessageOutput>(`/api/public/chat-messages`, input);
}

export interface SetAiOptInInput {
  optIn: boolean;
}
export interface SetAiOptInOutput {
  state: string;
  available: boolean;
  reason: string | null;
  optedIn: boolean;
}
/** The person's own choice to let the language model process their messages. Changes nothing else. */
export function setAiOptIn(input: SetAiOptInInput): Promise<SetAiOptInOutput> {
  return api.patch<SetAiOptInOutput>(`/api/public/ai-access`, input);
}

export interface StartDocsConnectInput {
  part: "drive" | "docs";
}
export interface StartDocsConnectOutput {
  authorizationUrl: string;
}
/** Starts read-only consent for Drive search or Docs reading and returns the Google address to open. */
export function startDocsConnect(input: StartDocsConnectInput): Promise<StartDocsConnectOutput> {
  return api.post<StartDocsConnectOutput>(`/api/public/docs`, input);
}

export interface StartMailConnectOutput {
  authorizationUrl: string;
}
/** Starts read-only Gmail consent for the caller and returns the Google address to open. */
export function startMailConnect(): Promise<StartMailConnectOutput> {
  return api.post<StartMailConnectOutput>(`/api/public/mail/connect`);
}

export interface TrackTaskInput {
  id: string;
  action: string;
}
export interface TrackTaskOutput {
  id: string;
  title: string;
  status: string;
  kind: string | null;
  minutes: number | null;
  start: string | null;
  end: string | null;
  day: string | null;
  goalId: string | null;
  goalTitle: string | null;
  startedAt: string | null;
  spentMinutes: number;
  onGoogle: boolean;
}
/** Start, pause, finish or reopen a task. Time is counted only while it runs. */
export function trackTask(input: TrackTaskInput): Promise<TrackTaskOutput> {
  const { id, ...rest } = input;
  return api.patch<TrackTaskOutput>(`/api/public/tasks/${encodeURIComponent(String(id))}`, rest);
}

export interface UpdateChatInput {
  id: string;
  title?: string;
  pinned?: boolean;
}
export interface UpdateChatOutput {
  id: string;
  title: string;
  pinned: boolean;
  lastMessageAt: string;
}
export function updateChat(input: UpdateChatInput): Promise<UpdateChatOutput> {
  const { id, ...rest } = input;
  return api.patch<UpdateChatOutput>(`/api/public/chats/${encodeURIComponent(String(id))}`, rest);
}

export interface UpdateReminderSettingsInput {
  enabled?: boolean;
  quietStart?: string;
  quietEnd?: string;
  snoozedUntil?: string | null;
}
export interface UpdateReminderSettingsOutput {
  enabled: boolean;
  quietStart: string;
  quietEnd: string;
  snoozedUntil: string | null;
}
export function updateReminderSettings(input: UpdateReminderSettingsInput = {}): Promise<UpdateReminderSettingsOutput> {
  return api.patch<UpdateReminderSettingsOutput>(`/api/public/reminders`, input);
}
