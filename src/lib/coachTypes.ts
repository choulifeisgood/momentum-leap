// Client-safe shapes shared by the coach UI and its server functions.

export type Proposal = {
  id: string;
  type: "goal" | "task";
  title: string;
  why?: string;
  /** task */
  minutes?: number;
  /** ISO instant; present when the task is a timed block */
  start?: string | null;
  /** YYYY-MM-DD local day for an untimed task */
  date?: string;
  /** existing task this card re-schedules instead of creating a new one */
  task_id?: string;
  outcome_id?: string;
  /** id of a goal card in the same message */
  goal_ref?: string;
  /** goal */
  deadline?: string;
  success_metric?: string;
  /** shown under the card, e.g. why a time was moved */
  note?: string;
  status: "proposed" | "saved" | "dismissed";
  saved_id?: string;
  google_event?: boolean;
};

export type Citation = {
  id: string;
  title: string;
  excerpt: string;
  starter: boolean;
  /** an approved Silicon method from the active founder release, not a Playbook entry */
  founder?: boolean;
  release?: number;
};

export type CoachMode = "ai" | "offline";

export type CoachMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  proposals: Proposal[];
  citations: Citation[];
  mode: CoachMode | null;
  created_at: string;
  /** How many earlier answers this reply keeps. */
  revisions?: number;
};

export type AiStatus = {
  available: boolean;
  model: string;
  /** which condition, if any, keeps the model off for this person */
  state: "ready" | "unconfigured" | "operator_off" | "opt_in_needed";
  /** why the AI is not in use, in plain words */
  reason: string | null;
};
