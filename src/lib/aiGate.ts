// Pure: whether the remote model may be used for one person, and how to say why not.
export type AiState = "ready" | "unconfigured" | "operator_off" | "opt_in_needed";
export type AiFailure = "timeout" | "cancelled" | "failed";

/** Every condition must hold before any text leaves the app; the first missing one is reported. */
export function decideAiState(c: { keySet: boolean; operatorVerified: boolean; optedIn: boolean }): AiState {
  if (!c.keySet) return "unconfigured";
  if (!c.operatorVerified) return "operator_off";
  if (!c.optedIn) return "opt_in_needed";
  return "ready";
}

export const AI_STATE_TEXT: Record<AiState, string | null> = {
  ready: null,
  unconfigured: "The language model isn't set up for this app, so replies use built-in rules.",
  operator_off: "The language model is switched off until the operator confirms it may be used, so replies use built-in rules.",
  opt_in_needed: "The language model is off for your account. You can turn it on in Settings; until then replies use built-in rules.",
};

export const AI_FAILURE_TEXT: Record<AiFailure, string> = {
  timeout: "The language model took too long, so this reply was built with fixed rules from your own data.",
  cancelled: "The request was cancelled, so this reply was built with fixed rules from your own data.",
  failed: "The language model didn't answer, so this reply was built with fixed rules from your own data.",
};
