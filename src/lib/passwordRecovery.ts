// Password recovery wording and link checks. Pure, so the rules are tested without sending mail.
// The session itself is validated by the auth client; nothing here reads or stores a token.

export const MIN_PASSWORD = 6;
export const RESET_PATH = "/reset-password";

export const RESET_SENT =
  "If an account uses that email, a reset link is on its way. It can take a few minutes; check your spam folder too.";
export const RESET_RATE_LIMITED = "Too many reset requests. Wait a few minutes, then try again.";
export const RESET_FAILED = "The reset email couldn't be requested just now. Check your connection and try again.";
export const LINK_EXPIRED = "This reset link has expired or was already used. Request a new one.";

type AuthErrorLike = { status?: number; code?: string; name?: string; message?: string } | null | undefined;

export function cleanEmail(raw: string): string | null {
  const email = raw.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : null;
}

function isRateLimit(error: AuthErrorLike) {
  return error?.status === 429 || /rate_limit/.test(error?.code ?? "");
}

type ResetClient = {
  resetPasswordForEmail: (email: string, options: { redirectTo: string }) => Promise<{ error: AuthErrorLike }>;
};

/** Asks for a reset email that returns to this site only. The answer never says whether the account exists. */
export async function requestPasswordReset(auth: ResetClient, rawEmail: string, origin: string): Promise<{ ok: boolean; message: string }> {
  const email = cleanEmail(rawEmail);
  if (!email) return { ok: false, message: "Enter a valid email address." };
  try {
    const { error } = await auth.resetPasswordForEmail(email, { redirectTo: `${origin}${RESET_PATH}` });
    if (!error) return { ok: true, message: RESET_SENT };
    if (isRateLimit(error)) return { ok: false, message: RESET_RATE_LIMITED };
    // A server-side refusal for one address is answered like success, so addresses can't be probed.
    if (error.status && error.status >= 400 && error.status < 500) return { ok: true, message: RESET_SENT };
    return { ok: false, message: RESET_FAILED };
  } catch {
    return { ok: false, message: RESET_FAILED };
  }
}

/** What the address says about a recovery link: an error means expired, a marker means the client is still checking it. */
export function recoveryLinkState(hash: string, search: string): "expired" | "pending" | "none" {
  const h = new URLSearchParams(hash.replace(/^#/, ""));
  const s = new URLSearchParams(search.replace(/^\?/, ""));
  if (h.get("error") || h.get("error_code") || s.get("error") || s.get("error_code")) return "expired";
  if (h.get("type") === "recovery" || s.get("code") || s.get("token_hash")) return "pending";
  return "none";
}

export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (password !== confirm) return "The two passwords don't match.";
  return null;
}

export function updateErrorMessage(error: AuthErrorLike): { message: string; expired: boolean } {
  if (error?.name === "AuthSessionMissingError" || error?.code === "session_not_found" || error?.status === 401 || error?.status === 403)
    return { message: LINK_EXPIRED, expired: true };
  if (isRateLimit(error)) return { message: "Too many attempts. Wait a few minutes, then try again.", expired: false };
  if (error?.code === "same_password") return { message: "Choose a password you haven't used for this account.", expired: false };
  if (error?.code === "weak_password") return { message: "That password is too easy to guess. Choose a longer or less common one.", expired: false };
  return { message: "The password couldn't be changed just now. Try again.", expired: false };
}
