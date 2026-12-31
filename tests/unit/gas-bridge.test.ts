import { beforeAll, describe, expect, it, vi } from "vitest";
import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import {
  buildSignedGasRequest,
  createFollowupEmailLimiter,
  sendFollowupReminderEmail,
  type FollowupReminderEmailContext,
} from "../../src/server/adoption/followup-email";
import { sendApplicationStatusEmail } from "../../src/server/adoption/application-email";

const GAS_WEB_APP_URL =
  "https://script.google.com/macros/s/AKfycb_vmBridge_020/exec";
const GOOGLE_ECHO_URL =
  "https://script.googleusercontent.com/macros/echo?user_content_key=vm-token&lib=vm-lib";
const SITE_URL = "https://adopt-shelter.tw";
const RECIPIENT = "adopter@care-home.tw";
const BASE_NOW = 1_772_382_600_000;

interface SentEmail {
  to: string;
  subject: string;
  body: string;
  htmlBody?: string;
  name: string;
}

interface TextOutput {
  setMimeType: (mimeType: string) => TextOutput;
  getContent: () => string;
  getMimeType: () => string;
}

let gasSource = "";

beforeAll(async () => {
  const codePath = path.resolve(
    process.cwd(),
    "scripts/google-apps-script/Code.gs",
  );
  gasSource = await readFile(codePath, "utf8");
});

function createGasHarness(options?: {
  initialProps?: Record<string, string>;
  remainingQuota?: number;
  now?: number;
  lockAvailable?: boolean;
  sendError?: Error | null;
  setPropertyError?: ((key: string, value: string) => Error | null) | null;
}) {
  const propsStore = new Map<string, string>(
    Object.entries(options?.initialProps ?? {}),
  );
  const sentEmails: SentEmail[] = [];
  const logs: string[] = [];
  let remainingQuota = options?.remainingQuota ?? 50;
  let currentNow = options?.now ?? BASE_NOW;
  let lockAvailable = options?.lockAvailable ?? true;
  let sendError: Error | null = options?.sendError ?? null;
  let setPropertyError: ((key: string, value: string) => Error | null) | null =
    options?.setPropertyError ?? null;
  let quotaCalls = 0;
  let tryLockCalls = 0;
  let releaseLockCalls = 0;
  let uuidCalls = 0;

  const MockDate = class extends Date {
    static override now(): number {
      return currentNow;
    }
  };

  const sandbox = {
    Date: MockDate,
    Utilities: {
      Charset: { UTF_8: "UTF_8" },
      getUuid: () => {
        uuidCalls += 1;
        return randomUUID();
      },
      computeHmacSha256Signature: (
        value: string,
        key: string,
        charset: string,
      ) => {
        expect(charset).toBe("UTF_8");
        const buf = createHmac("sha256", key)
          .update(value, "utf8")
          .digest();
        // Match real GAS Byte[] semantics: signed integers -128..127.
        return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => propsStore.get(k) ?? null,
        setProperty: (k: string, v: string) => {
          const strVal = String(v);
          const err = setPropertyError?.(k, strVal) ?? null;
          if (err) throw err;
          propsStore.set(k, strVal);
        },
        deleteProperty: (k: string) => {
          propsStore.delete(k);
        },
        getProperties: () => Object.fromEntries(propsStore.entries()),
      }),
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => {
          tryLockCalls += 1;
          return lockAvailable;
        },
        releaseLock: () => {
          releaseLockCalls += 1;
        },
      }),
    },
    MailApp: {
      getRemainingDailyQuota: () => {
        quotaCalls += 1;
        return remainingQuota;
      },
      sendEmail: (msg: SentEmail) => {
        if (sendError) throw sendError;
        sentEmails.push(msg);
        remainingQuota -= 1;
      },
    },
    ContentService: {
      MimeType: { JSON: "application/json" },
      createTextOutput: (content: string): TextOutput => {
        let mimeType = "text/plain";
        const output: TextOutput = {
          setMimeType(nextMimeType: string) {
            mimeType = nextMimeType;
            return output;
          },
          getContent: () => content,
          getMimeType: () => mimeType,
        };
        return output;
      },
    },
    Logger: {
      log: (...args: unknown[]) => logs.push(args.map(String).join(" ")),
    },
    console: {
      log: (...args: unknown[]) => logs.push(args.map(String).join(" ")),
      warn: (...args: unknown[]) => logs.push(args.map(String).join(" ")),
      error: (...args: unknown[]) => logs.push(args.map(String).join(" ")),
    },
  };

  const context = vm.createContext(sandbox);
  vm.runInContext(gasSource, context, { filename: "Code.gs" });

  function runSetup() {
    return vm.runInContext("setup()", context) as {
      initialized: boolean;
      hasSecret: boolean;
      remainingQuota: number;
    };
  }

  function invokeDoPost(rawContents: string) {
    const output = context.doPost({
      postData: { contents: rawContents },
    }) as TextOutput;
    expect(output.getMimeType()).toBe("application/json");
    return JSON.parse(output.getContent()) as {
      ok: boolean;
      id?: string;
      duplicate?: boolean;
      error?: string;
    };
  }

  function createBridgeFetch() {
    let lastEchoBody: string | null = null;
    const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
      if (url === GAS_WEB_APP_URL) {
        expect(init?.method).toBe("POST");
        expect(init?.redirect).toBe("manual");
        const raw = String(init?.body ?? "");
        const output = context.doPost({
          postData: { contents: raw },
        }) as TextOutput;
        lastEchoBody = output.getContent();
        return new Response(null, {
          status: 302,
          headers: { Location: GOOGLE_ECHO_URL },
        });
      }
      if (url === GOOGLE_ECHO_URL) {
        expect(init?.method).toBe("GET");
        expect(init?.redirect).toBe("error");
        expect(init?.body).toBeUndefined();
        expect(init?.headers).toBeUndefined();
        return new Response(lastEchoBody ?? "{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error(`Unexpected network URL: ${String(url)}`);
    });
    return fetchMock;
  }

  return {
    propsStore,
    sentEmails,
    logs,
    runSetup,
    invokeDoPost,
    createBridgeFetch,
    setNow: (ms: number) => {
      currentNow = ms;
    },
    setQuota: (q: number) => {
      remainingQuota = q;
    },
    setLockAvailable: (ok: boolean) => {
      lockAvailable = ok;
    },
    setSendError: (err: Error | null) => {
      sendError = err;
    },
    setSetPropertyError: (
      handler: ((key: string, value: string) => Error | null) | null,
    ) => {
      setPropertyError = handler;
    },
    stats: () => ({ quotaCalls, tryLockCalls, releaseLockCalls, uuidCalls }),
  };
}

const baseContext: FollowupReminderEmailContext = {
  kind: "followup_reminder",
  followupId: "fu-vm-020",
  petName: "豆漿",
  sequence: 1,
  dueAt: new Date("2026-03-01T16:30:00Z"),
};

describe("Code.gs GAS V8 bridge via node:vm", () => {
  it("setup() generates a 64-hex secret from two UUIDs once, triggers quota auth, never overwrites, and logs nothing sensitive", () => {
    const gas = createGasHarness({ remainingQuota: 88 });
    const first = gas.runSetup();
    const secret = gas.propsStore.get("GAS_SHARED_SECRET");

    expect(first).toEqual({
      initialized: true,
      hasSecret: true,
      remainingQuota: 88,
    });
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect(gas.stats().uuidCalls).toBe(2);
    expect(gas.stats().quotaCalls).toBe(1);
    expect(gas.logs).toEqual([]);

    const second = gas.runSetup();
    expect(second).toEqual({
      initialized: false,
      hasSecret: true,
      remainingQuota: 88,
    });
    expect(gas.propsStore.get("GAS_SHARED_SECRET")).toBe(secret);
    expect(gas.stats().uuidCalls).toBe(2);
    expect(gas.stats().quotaCalls).toBe(2);
    expect(gas.logs).toEqual([]);
  });

  it("bridges Node signed requests through simulated 302 to real Code.gs doPost for UTF-8 zh-TW and English emails", async () => {
    const gas = createGasHarness();
    gas.runSetup();
    const sharedSecret = gas.propsStore.get("GAS_SHARED_SECRET")!;
    const bridgeFetch = gas.createBridgeFetch();

    const zhResult = await sendFollowupReminderEmail({
      config: {
        status: "ready",
        webAppUrl: GAS_WEB_APP_URL,
        sharedSecret,
        siteOrigin: SITE_URL,
      },
      notificationId: "note-zh-020",
      user: {
        email: RECIPIENT,
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
      context: baseContext,
      fetchImpl: bridgeFetch,
      now: () => BASE_NOW,
      onWarn: () => {},
    });

    expect(zhResult).toEqual({ ok: true, id: "note-zh-020", attempts: 1 });
    expect(gas.sentEmails).toHaveLength(1);
    expect(gas.sentEmails[0].to).toBe(RECIPIENT);
    expect(gas.sentEmails[0].name).toBe("浪抵家");
    expect(gas.sentEmails[0].subject).toContain("浪抵家");
    expect(gas.sentEmails[0].body).toContain("豆漿");
    expect(gas.sentEmails[0].body).toContain("2026-03-02");
    expect(gas.sentEmails[0].htmlBody).toContain("豆漿");
    expect(gas.sentEmails[0].htmlBody).toContain(
      `${SITE_URL}/me/followups#report-fu-vm-020`,
    );

    const enResult = await sendFollowupReminderEmail({
      config: {
        status: "ready",
        webAppUrl: GAS_WEB_APP_URL,
        sharedSecret,
        siteOrigin: SITE_URL,
      },
      notificationId: "note-en-020",
      user: {
        email: RECIPIENT,
        locale: "en",
        isDemo: false,
        suspendedAt: null,
      },
      context: { ...baseContext, sequence: 2 },
      fetchImpl: bridgeFetch,
      now: () => BASE_NOW,
      onWarn: () => {},
    });

    expect(enResult).toEqual({ ok: true, id: "note-en-020", attempts: 1 });
    expect(gas.sentEmails).toHaveLength(2);
    expect(gas.sentEmails[1].subject).toContain("check-in 2");
    expect(gas.sentEmails[1].body).toContain("豆漿");
    expect(gas.sentEmails[1].htmlBody).toContain("Check-in 2 (Month 1)");
    expect(gas.logs).toEqual([]);
  });

  it("rejects missing config, wrong secret, tampered payload, expired/future timestamps, and invalid fields", () => {
    const unconfigured = createGasHarness();
    const unconfRes = unconfigured.invokeDoPost(
      JSON.stringify({ payload: "{}", signature: "a".repeat(64) }),
    );
    expect(unconfRes).toEqual({ ok: false, error: "not_configured" });

    const gas = createGasHarness();
    gas.runSetup();
    const secret = gas.propsStore.get("GAS_SHARED_SECRET")!;
    const wrongSecret = "f".repeat(64);

    const validPayloadObj = {
      ts: BASE_NOW,
      notificationId: "note-valid",
      to: RECIPIENT,
      subject: "浪抵家提醒",
      text: "內容",
      html: "<p>內容</p>",
    };

    // Wrong secret
    const wrongSigned = buildSignedGasRequest(validPayloadObj, wrongSecret);
    expect(gas.invokeDoPost(wrongSigned.body)).toEqual({
      ok: false,
      error: "invalid_signature",
    });

    // Tampered payload after signing
    const goodSigned = buildSignedGasRequest(validPayloadObj, secret);
    expect(
      gas.invokeDoPost(
        JSON.stringify({
          payload: goodSigned.payload.replace(RECIPIENT, "evil@attacker.tw"),
          signature: goodSigned.signature,
        }),
      ),
    ).toEqual({ ok: false, error: "invalid_signature" });

    // Expired past (> 5 min) & future (> 5 min)
    for (const ts of [BASE_NOW - 5 * 60 * 1000 - 1, BASE_NOW + 5 * 60 * 1000 + 1]) {
      const expired = buildSignedGasRequest(
        { ...validPayloadObj, ts },
        secret,
      );
      expect(gas.invokeDoPost(expired.body)).toEqual({
        ok: false,
        error: "expired",
      });
    }

    // Invalid fields (multiple recipients, display name, CRLF subject, bad id)
    for (const [override, expectedError] of [
      [{ to: "a@b.tw, c@d.tw" }, "invalid_recipient"],
      [{ to: "Name <a@b.tw>" }, "invalid_recipient"],
      [{ subject: "ok\r\nBcc: evil@b.tw" }, "invalid_subject"],
      [{ notificationId: "bad id!" }, "invalid_notification_id"],
      [{ text: "   " }, "invalid_text"],
      [{ html: "" }, "invalid_html"],
      [{ html: "   " }, "invalid_html"],
      [{ html: "bad\0html" }, "invalid_html"],
    ] as const) {
      const bad = buildSignedGasRequest(
        { ...validPayloadObj, ...override },
        secret,
      );
      expect(gas.invokeDoPost(bad.body), expectedError).toEqual({
        ok: false,
        error: expectedError,
      });
    }

    expect(gas.sentEmails).toHaveLength(0);
    expect(gas.logs).toEqual([]);
  });

  it("deduplicates replays, cleans expired dedup keys only, and stores only ID + timestamp", () => {
    const gas = createGasHarness({ now: BASE_NOW });
    gas.runSetup();
    const secret = gas.propsStore.get("GAS_SHARED_SECRET")!;
    gas.propsStore.set(
      "sent_nid_old",
      String(BASE_NOW - 16 * 60 * 1000),
    );
    gas.propsStore.set(
      "sent_nid_old_neg",
      String(-(BASE_NOW - 16 * 60 * 1000)),
    );
    gas.propsStore.set(
      "sent_nid_fresh",
      String(BASE_NOW - 2 * 60 * 1000),
    );
    gas.propsStore.set(
      "sent_nid_fresh_neg",
      String(-(BASE_NOW - 2 * 60 * 1000)),
    );

    const signed = buildSignedGasRequest(
      {
        ts: BASE_NOW,
        notificationId: "note-dedup-1",
        to: RECIPIENT,
        subject: "浪抵家提醒",
        text: "內容",
        html: "<p>內容</p>",
      },
      secret,
    );

    expect(gas.invokeDoPost(signed.body)).toEqual({
      ok: true,
      id: "note-dedup-1",
      duplicate: false,
    });
    expect(gas.propsStore.has("sent_nid_old")).toBe(false);
    expect(gas.propsStore.has("sent_nid_old_neg")).toBe(false);
    expect(gas.propsStore.has("sent_nid_fresh")).toBe(true);
    expect(gas.propsStore.has("sent_nid_fresh_neg")).toBe(true);
    expect(gas.propsStore.get("sent_nid_note-dedup-1")).toBe(String(BASE_NOW));

    // Replay after confirmed success returns duplicate:true without sending a second email
    expect(gas.invokeDoPost(signed.body)).toEqual({
      ok: true,
      id: "note-dedup-1",
      duplicate: true,
    });

    // Replay while negative (unconfirmed) marker is active returns delivery_unconfirmed without sending
    const freshNegSigned = buildSignedGasRequest(
      {
        ts: BASE_NOW,
        notificationId: "fresh_neg",
        to: RECIPIENT,
        subject: "浪抵家提醒",
        text: "內容",
        html: "<p>內容</p>",
      },
      secret,
    );
    expect(gas.invokeDoPost(freshNegSigned.body)).toEqual({
      ok: false,
      error: "delivery_unconfirmed",
    });
    expect(gas.propsStore.get("sent_nid_fresh_neg")).toBe(
      String(-(BASE_NOW - 2 * 60 * 1000)),
    );
    expect(gas.sentEmails).toHaveLength(1);
    expect(gas.stats().tryLockCalls).toBe(3);
    expect(gas.stats().releaseLockCalls).toBe(3);

    // Ensure stored dedup property contains no PII / email / body
    for (const [key, value] of gas.propsStore.entries()) {
      if (key === "GAS_SHARED_SECRET") continue;
      expect(key.startsWith("sent_nid_")).toBe(true);
      expect(value).toMatch(/^-?\d+$/);
      expect(key + value).not.toContain(RECIPIENT);
    }
  });

  it("fails safely on quota exceeded, lock contention, and MailApp send error without duplicate retry", async () => {
    const gas = createGasHarness({ remainingQuota: 0 });
    gas.runSetup();
    const secret = gas.propsStore.get("GAS_SHARED_SECRET")!;
    const warnings: unknown[] = [];

    const quotaRes = await sendFollowupReminderEmail({
      config: {
        status: "ready",
        webAppUrl: GAS_WEB_APP_URL,
        sharedSecret: secret,
        siteOrigin: SITE_URL,
      },
      notificationId: "note-quota-0",
      user: {
        email: RECIPIENT,
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
      context: baseContext,
      fetchImpl: gas.createBridgeFetch(),
      now: () => BASE_NOW,
      onWarn: (w) => warnings.push(w),
    });

    expect(quotaRes).toEqual({
      ok: false,
      skipped: false,
      reason: "bridge_rejected",
      status: 200,
      attempts: 1,
    });
    expect(gas.sentEmails).toHaveLength(0);
    expect(JSON.stringify(warnings)).not.toContain(secret);
    expect(JSON.stringify(warnings)).not.toContain(RECIPIENT);

    // Lock busy
    gas.setQuota(10);
    gas.setLockAvailable(false);
    const req = buildSignedGasRequest(
      {
        ts: BASE_NOW,
        notificationId: "note-busy-1",
        to: RECIPIENT,
        subject: "浪抵家提醒",
        text: "內容",
        html: "<p>內容</p>",
      },
      secret,
    );
    expect(gas.invokeDoPost(req.body)).toEqual({ ok: false, error: "busy" });
    expect(gas.sentEmails).toHaveLength(0);

    // MailApp throws: lock released, negative marker preserved so replay returns delivery_unconfirmed without resending
    gas.setLockAvailable(true);
    gas.setSendError(new Error(`boom ${secret} ${RECIPIENT}`));
    const sendFailReq = buildSignedGasRequest(
      {
        ts: BASE_NOW,
        notificationId: "note-send-fail-1",
        to: RECIPIENT,
        subject: "浪抵家提醒",
        text: "內容",
        html: "<p>內容</p>",
      },
      secret,
    );
    expect(gas.invokeDoPost(sendFailReq.body)).toEqual({
      ok: false,
      error: "send_failed",
    });
    expect(gas.propsStore.get("sent_nid_note-send-fail-1")).toBe(
      String(-BASE_NOW),
    );
    gas.setSendError(null);
    expect(gas.invokeDoPost(sendFailReq.body)).toEqual({
      ok: false,
      error: "delivery_unconfirmed",
    });
    expect(gas.propsStore.get("sent_nid_note-send-fail-1")).toBe(
      String(-BASE_NOW),
    );
    expect(gas.sentEmails).toHaveLength(0);

    // Post-send property update throws: negative marker stays, returns delivery_unconfirmed (never ok:true), replay does not resend
    gas.setSetPropertyError((key, value) =>
      key === "sent_nid_note-post-fail-1" && Number(value) > 0
        ? new Error(`state write failed ${secret} ${RECIPIENT}`)
        : null,
    );
    const postFailReq = buildSignedGasRequest(
      {
        ts: BASE_NOW,
        notificationId: "note-post-fail-1",
        to: RECIPIENT,
        subject: "浪抵家提醒",
        text: "內容",
        html: "<p>內容</p>",
      },
      secret,
    );
    expect(gas.invokeDoPost(postFailReq.body)).toEqual({
      ok: false,
      error: "delivery_unconfirmed",
    });
    expect(gas.propsStore.get("sent_nid_note-post-fail-1")).toBe(
      String(-BASE_NOW),
    );
    expect(gas.sentEmails).toHaveLength(1);

    gas.setSetPropertyError(null);
    expect(gas.invokeDoPost(postFailReq.body)).toEqual({
      ok: false,
      error: "delivery_unconfirmed",
    });
    expect(gas.propsStore.get("sent_nid_note-post-fail-1")).toBe(
      String(-BASE_NOW),
    );
    expect(gas.sentEmails).toHaveLength(1);

    // After 15-minute TTL expires, negative marker is cleaned up and a fresh request can succeed
    const laterNow = BASE_NOW + 16 * 60 * 1000;
    gas.setNow(laterNow);
    const expiredNegRetry = buildSignedGasRequest(
      {
        ts: laterNow,
        notificationId: "note-send-fail-1",
        to: RECIPIENT,
        subject: "浪抵家提醒",
        text: "內容",
        html: "<p>內容</p>",
      },
      secret,
    );
    expect(gas.invokeDoPost(expiredNegRetry.body)).toEqual({
      ok: true,
      id: "note-send-fail-1",
      duplicate: false,
    });
    expect(gas.propsStore.get("sent_nid_note-send-fail-1")).toBe(
      String(laterNow),
    );
    expect(gas.sentEmails).toHaveLength(2);
    expect(gas.logs).toEqual([]);
  });

  it("bridges signed application_status requests to Code.gs, deduplicates replayed notificationId, and still sends a new ID", async () => {
    const gas = createGasHarness({ now: BASE_NOW });
    gas.runSetup();
    const sharedSecret = gas.propsStore.get("GAS_SHARED_SECRET")!;
    const bridgeFetch = gas.createBridgeFetch();
    const limiter = createFollowupEmailLimiter({ minIntervalMs: 0 });
    const config = {
      status: "ready" as const,
      webAppUrl: GAS_WEB_APP_URL,
      sharedSecret,
      siteOrigin: SITE_URL,
    };

    const first = await sendApplicationStatusEmail({
      config,
      notificationId: "app-status-041-1",
      user: {
        email: RECIPIENT,
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
      context: {
        kind: "application_status",
        status: "HOME_VISIT",
        petName: "豆漿",
      },
      fetchImpl: bridgeFetch,
      now: () => BASE_NOW,
      limiter,
      onWarn: () => {},
    });

    expect(first).toEqual({ ok: true, id: "app-status-041-1", attempts: 1 });
    expect(gas.sentEmails).toHaveLength(1);
    expect(gas.sentEmails[0].to).toBe(RECIPIENT);
    expect(gas.sentEmails[0].name).toBe("浪抵家");
    expect(gas.sentEmails[0].subject).toBe("浪抵家｜豆漿 領養申請進入家訪階段");
    expect(gas.sentEmails[0].body).toContain("豆漿");
    expect(gas.sentEmails[0].body).toContain("家訪時間與方式仍待雙方協調");
    expect(gas.sentEmails[0].body).toContain("「我的帳戶」→「領養進度」");
    expect(gas.sentEmails[0].body).not.toContain(SITE_URL);
    expect(gas.sentEmails[0].body).not.toMatch(/https?:\/\//i);
    // mail-046 AC3: default progress email is true plain-text without htmlBody
    expect(gas.sentEmails[0].htmlBody).toBeUndefined();
    expect("htmlBody" in gas.sentEmails[0]).toBe(false);

    // Capture the real signed POST body and replay it directly against Code.gs doPost
    const firstPostBody = String(bridgeFetch.mock.calls[0]?.[1]?.body ?? "");
    const replayRaw = gas.invokeDoPost(firstPostBody);
    expect(replayRaw).toEqual({
      ok: true,
      id: "app-status-041-1",
      duplicate: true,
    });
    expect(gas.sentEmails).toHaveLength(1);

    // Also replay sequentially through sendApplicationStatusEmail + bridgeFetch
    const replayViaBridge = await sendApplicationStatusEmail({
      config,
      notificationId: "app-status-041-1",
      user: {
        email: RECIPIENT,
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
      context: {
        kind: "application_status",
        status: "HOME_VISIT",
        petName: "豆漿",
      },
      fetchImpl: bridgeFetch,
      now: () => BASE_NOW,
      limiter,
      onWarn: () => {},
    });
    expect(replayViaBridge).toEqual({
      ok: true,
      id: "app-status-041-1",
      attempts: 1,
    });
    expect(bridgeFetch).toHaveBeenCalledTimes(4);
    expect(gas.sentEmails).toHaveLength(1);

    // A distinct notificationId still triggers MailApp.sendEmail; multipart mode restores htmlBody
    const second = await sendApplicationStatusEmail({
      config,
      notificationId: "app-status-041-2",
      user: {
        email: RECIPIENT,
        locale: "en",
        isDemo: false,
        suspendedAt: null,
      },
      context: {
        kind: "application_status",
        status: "APPROVED",
        petName: "Mochi",
      },
      format: "multipart",
      fetchImpl: bridgeFetch,
      now: () => BASE_NOW,
      limiter,
      onWarn: () => {},
    });
    expect(second).toEqual({ ok: true, id: "app-status-041-2", attempts: 1 });
    expect(bridgeFetch).toHaveBeenCalledTimes(6);
    expect(gas.sentEmails).toHaveLength(2);
    expect(gas.sentEmails[1].name).toBe("浪抵家");
    expect(gas.sentEmails[1].subject).toBe(
      "LangDiJia | Mochi adoption application approved",
    );
    expect(gas.sentEmails[1].body).toContain("Mochi");
    expect(gas.sentEmails[1].body).toContain(
      "Handoff timing and details still need to be arranged",
    );
    expect(gas.sentEmails[1].body).toContain("My account → Applications");
    expect(gas.sentEmails[1].body).not.toContain(SITE_URL);
    expect(gas.sentEmails[1].body).not.toMatch(/https?:\/\//i);
    expect(gas.sentEmails[1].htmlBody).toContain('lang="en"');
    expect(gas.sentEmails[1].htmlBody).not.toContain("href=");
    expect(gas.sentEmails[1].htmlBody).not.toMatch(/<(?:a|button|img|style|script)\b/i);
    const enHtmlParagraphs = Array.from(
      gas.sentEmails[1].htmlBody!.matchAll(/<p>([\s\S]*?)<\/p>/g),
    ).map((m) => m[1] ?? "");
    expect(enHtmlParagraphs).toEqual(gas.sentEmails[1].body.split("\n\n"));

    // Unsafe pet name falls back to generic subject without newline, PII, or URL through Code.gs
    const unsafe = await sendApplicationStatusEmail({
      config,
      notificationId: "app-status-051-unsafe",
      user: {
        email: RECIPIENT,
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
      context: {
        kind: "application_status",
        status: "NEED_INFO",
        petName: "evil.example\r\nBcc: attacker@evil.test 0912345678",
      },
      fetchImpl: bridgeFetch,
      now: () => BASE_NOW,
      limiter,
      onWarn: () => {},
    });
    expect(unsafe).toEqual({
      ok: true,
      id: "app-status-051-unsafe",
      attempts: 1,
    });
    expect(gas.sentEmails).toHaveLength(3);
    expect(gas.sentEmails[2].name).toBe("浪抵家");
    expect(gas.sentEmails[2].subject).toBe("浪抵家｜領養申請待補件");
    expect(gas.sentEmails[2].subject).not.toMatch(/[\r\n]/);
    expect(gas.sentEmails[2].subject).not.toContain("evil.example");
    expect(gas.sentEmails[2].subject).not.toContain("attacker@evil.test");
    expect(gas.sentEmails[2].subject).not.toContain("0912345678");
    expect(gas.logs).toEqual([]);
    for (const [key, value] of gas.propsStore.entries()) {
      if (key === "GAS_SHARED_SECRET") continue;
      expect(key.startsWith("sent_nid_")).toBe(true);
      expect(value).toMatch(/^-?\d+$/);
      expect(key + value).not.toContain(RECIPIENT);
    }
  });
});
