import { describe, expect, it, vi } from "vitest";
import {
  LINK_EXPIRED, RESET_FAILED, RESET_RATE_LIMITED, RESET_SENT,
  passwordProblem, recoveryLinkState, requestPasswordReset, updateErrorMessage,
} from "@/lib/passwordRecovery";

const origin = "https://example.test";

describe("requesting a reset", () => {
  it("returns to this site's reset page and answers neutrally", async () => {
    const resetPasswordForEmail = vi.fn().mockResolvedValue({ error: null });
    const r = await requestPasswordReset({ resetPasswordForEmail }, "  a@example.com ", origin);
    expect(resetPasswordForEmail).toHaveBeenCalledWith("a@example.com", { redirectTo: "https://example.test/reset-password" });
    expect(r).toEqual({ ok: true, message: RESET_SENT });
  });
  it("gives the same answer when the server refuses one address", async () => {
    const r = await requestPasswordReset({ resetPasswordForEmail: async () => ({ error: { status: 400, message: "User not found" } }) }, "b@example.com", origin);
    expect(r).toEqual({ ok: true, message: RESET_SENT });
    expect(r.message).not.toMatch(/not found/i);
  });
  it("reports a rate limit and a failed request plainly", async () => {
    expect((await requestPasswordReset({ resetPasswordForEmail: async () => ({ error: { status: 429, code: "over_email_send_rate_limit" } }) }, "a@example.com", origin)).message).toBe(RESET_RATE_LIMITED);
    expect((await requestPasswordReset({ resetPasswordForEmail: async () => ({ error: { status: 500 } }) }, "a@example.com", origin)).message).toBe(RESET_FAILED);
    expect((await requestPasswordReset({ resetPasswordForEmail: async () => { throw new Error("offline"); } }, "a@example.com", origin)).message).toBe(RESET_FAILED);
  });
  it("sends nothing for an invalid address", async () => {
    const resetPasswordForEmail = vi.fn();
    expect((await requestPasswordReset({ resetPasswordForEmail }, "not-an-email", origin)).ok).toBe(false);
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });
});

describe("recovery link", () => {
  it("reads expired, pending and absent links", () => {
    expect(recoveryLinkState("#error=access_denied&error_code=otp_expired", "")).toBe("expired");
    expect(recoveryLinkState("#access_token=x&type=recovery", "")).toBe("pending");
    expect(recoveryLinkState("", "?code=abc")).toBe("pending");
    expect(recoveryLinkState("", "")).toBe("none");
    expect(recoveryLinkState("#access_token=x&type=signup", "")).toBe("none");
  });
});

describe("new password", () => {
  it("needs length and a matching confirmation", () => {
    expect(passwordProblem("abc", "abc")).toMatch(/at least 6/);
    expect(passwordProblem("abcdef", "abcdeg")).toMatch(/don't match/);
    expect(passwordProblem("abcdef", "abcdef")).toBeNull();
  });
  it("maps update failures without echoing server text", () => {
    expect(updateErrorMessage({ name: "AuthSessionMissingError" })).toEqual({ message: LINK_EXPIRED, expired: true });
    expect(updateErrorMessage({ code: "same_password", status: 422 }).expired).toBe(false);
    expect(updateErrorMessage({ status: 500, message: "db exploded" }).message).not.toMatch(/exploded/);
  });
});
