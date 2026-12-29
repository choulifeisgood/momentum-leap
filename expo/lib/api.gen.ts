// lovable-skill: expo-backend-api@14. Generated from src/routes/api/public/ by `bun run gen:api`; do not edit.
import { api, setTokenProvider } from "./lovable-api";
import { getAccessToken } from "./api-auth";

export { ApiError } from "./lovable-api";

setTokenProvider(getAccessToken);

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

export interface GetChatInput {
  id: string;
  before?: string;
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
  }[];
  hasMore: boolean;
}
/** One conversation with its newest messages, oldest first; `before` pages further back. */
export function getChat(input: GetChatInput): Promise<GetChatOutput> {
  const { id, ...rest } = input;
  return api.get<GetChatOutput>(`/api/public/chats/${encodeURIComponent(String(id))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetHomeInput {
  tz: string;
}
export interface GetHomeOutput {
  name: string | null;
  aiAvailable: boolean;
  aiReason: string | null;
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

export interface ListChatsInput {
  q?: string;
}
export interface ListChatsOutput {
  chats: {
    id: string;
    title: string;
    pinned: boolean;
    lastMessageAt: string;
  }[];
}
/** The caller's conversations, newest first; q searches titles and the exact message text. */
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
  };
}
/** Stores the message exactly as written and returns the reply. Ids come from the phone, so a retry never duplicates. */
export function sendChatMessage(input: SendChatMessageInput): Promise<SendChatMessageOutput> {
  return api.post<SendChatMessageOutput>(`/api/public/chat-messages`, input);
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
