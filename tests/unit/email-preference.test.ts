import { describe, expect, it } from "vitest";
import {
  computeEmailBindingHash,
  generateVerificationCode,
  hashVerificationCode,
  maskEmailForDisplay,
  renderEmailVerificationEmail,
  resolveApplicationEmailPreference,
  verifyVerificationCodeHash,
} from "../../src/server/adoption/email-preference";

describe("email preference crypto & rendering helpers", () => {
  it("binds email hash deterministically to both userId and normalized address", () => {
    const h1 = computeEmailBindingHash("user-a", "Alice@Example.TW");
    const h2 = computeEmailBindingHash("user-a", "  alice@example.tw ");
    const hOtherUser = computeEmailBindingHash("user-b", "alice@example.tw");
    const hOtherEmail = computeEmailBindingHash("user-a", "bob@example.tw");

    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h1).not.toBe(hOtherUser);
    expect(h1).not.toBe(hOtherEmail);
  });

  it("hashes OTP codes with unique random salt via scrypt and verifies only matching user+email+code", () => {
    const emailHash = computeEmailBindingHash("user-1", "member@care-home.tw");
    const otherEmailHash = computeEmailBindingHash("user-1", "other@care-home.tw");
    const h1 = hashVerificationCode("user-1", emailHash, "482910");
    const h2 = hashVerificationCode("user-1", emailHash, "482910");

    expect(h1).not.toBe(h2);
    expect(h1).not.toContain("482910");
    expect(verifyVerificationCodeHash("user-1", emailHash, "482910", h1)).toBe(true);
    expect(verifyVerificationCodeHash("user-1", emailHash, "482911", h1)).toBe(false);
    expect(verifyVerificationCodeHash("user-1", emailHash, "48291", h1)).toBe(false);
    expect(verifyVerificationCodeHash("user-2", emailHash, "482910", h1)).toBe(false);
    expect(verifyVerificationCodeHash("user-1", otherEmailHash, "482910", h1)).toBe(
      false,
    );
    expect(verifyVerificationCodeHash("user-1", emailHash, "482910", "malformed")).toBe(
      false,
    );
  });

  it("generates 6-digit codes, masks emails safely, and renders true plain-text verification emails without links", () => {
    for (let i = 0; i < 20; i++) {
      expect(generateVerificationCode()).toMatch(/^\d{6}$/);
    }
    expect(maskEmailForDisplay("alice@care-home.tw")).toBe("al***@care-home.tw");
    expect(maskEmailForDisplay("a@care-home.tw")).toBe("a***@care-home.tw");
    expect(maskEmailForDisplay("bad")).toBe("***");

    const zh = renderEmailVerificationEmail({ locale: "zh-TW", code: "123456" });
    const en = renderEmailVerificationEmail({ locale: "en", code: "654321" });

    expect(zh.subject).toBe("浪抵家｜領養進度通知驗證碼");
    expect(zh.text).toContain("123456");
    expect(zh.text).toContain("10 分鐘");
    expect(zh.text).not.toMatch(/https?:\/\//i);
    expect("html" in zh).toBe(false);

    expect(en.subject).toBe("LangDiJia | Email notification verification code");
    expect(en.text).toContain("654321");
    expect(en.text).toContain("10 minutes");
    expect(en.text).not.toMatch(/https?:\/\//i);
    expect("html" in en).toBe(false);
  });

  it("resolves preference state accurately for legacy, disabled, verified, changed-email, and malformed records", () => {
    const userId = "u-resolve";
    const email = "member@care-home.tw";
    const hash = computeEmailBindingHash(userId, email);
    const now = new Date("2026-04-01T00:00:00Z");

    // Legacy member without preference row remains enabled (unverified)
    expect(resolveApplicationEmailPreference(userId, email, null)).toEqual({
      enabled: true,
      verified: false,
      emailChanged: false,
    });

    // Legacy throttle-only row (no prior verification) remains enabled (unverified)
    expect(
      resolveApplicationEmailPreference(userId, email, {
        enabled: true,
        verifiedAt: null,
        verifiedEmailHash: null,
      }),
    ).toEqual({
      enabled: true,
      verified: false,
      emailChanged: false,
    });

    // Explicitly disabled (including newly registered members)
    expect(
      resolveApplicationEmailPreference(userId, email, {
        enabled: false,
        verifiedAt: null,
        verifiedEmailHash: null,
      }),
    ).toEqual({
      enabled: false,
      verified: false,
      emailChanged: false,
    });

    // Verified with matching normalized email
    expect(
      resolveApplicationEmailPreference(
        userId,
        "  MEMBER@care-home.tw ",
        {
          enabled: true,
          verifiedAt: now,
          verifiedEmailHash: hash,
        },
      ),
    ).toEqual({
      enabled: true,
      verified: true,
      emailChanged: false,
    });

    // Verified email changed -> treated as off until re-verified
    expect(
      resolveApplicationEmailPreference(userId, "changed@care-home.tw", {
        enabled: true,
        verifiedAt: now,
        verifiedEmailHash: hash,
      }),
    ).toEqual({
      enabled: false,
      verified: false,
      emailChanged: true,
    });

    // Corrupted partial verification record -> treated as off until re-verified
    expect(
      resolveApplicationEmailPreference(userId, email, {
        enabled: true,
        verifiedAt: now,
        verifiedEmailHash: null,
      }),
    ).toEqual({
      enabled: false,
      verified: false,
      emailChanged: true,
    });
    expect(
      resolveApplicationEmailPreference(userId, email, {
        enabled: true,
        verifiedAt: null,
        verifiedEmailHash: hash,
      }),
    ).toEqual({
      enabled: false,
      verified: false,
      emailChanged: true,
    });
  });
});
