/**
 * 浪抵家｜領養關懷中心 — Google Apps Script (V8) 回報提醒寄信橋接程式
 *
 * 使用步驟：
 * 1. 於 script.google.com 建立新專案，將本檔完整內容貼入 Code.gs（V8 執行環境）。
 * 2. 手動執行一次 setup()：首次會產生 64 位十六進位密鑰並寫入 Script Properties
 *    （GAS_SHARED_SECRET），不覆寫既有值、不寫入日誌，同時觸發 Gmail 授權。
 * 3. 到「專案設定 → 指令碼屬性」複製 GAS_SHARED_SECRET。
 * 4. 點選「部署 → 新增部署作業 → 網頁應用程式」：
 *    - 執行身分：我
 *    - 誰可以存取：任何人（免登入；由 HMAC-SHA256 簽章驗證呼叫端）
 * 5. 將部署產生的 /exec 網址與 GAS_SHARED_SECRET 填入伺服器環境變數。
 */

const SECRET_PROPERTY_KEY = "GAS_SHARED_SECRET";
const DEDUP_PREFIX = "sent_nid_";
const SENDER_NAME = "浪抵家｜領養關懷中心";

const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
// 涵蓋完整有效窗：ts 可領先現在 5 分鐘，且在 ts + 5 分鐘前皆有效（最長 10 分鐘），故保留 15 分鐘。
const DEDUP_TTL_MS = 15 * 60 * 1000;
const LOCK_TIMEOUT_MS = 10 * 1000;

const MAX_ENVELOPE_CHARS = 120 * 1000;
const MAX_NOTIFICATION_ID_CHARS = 200;
const MAX_SUBJECT_CHARS = 200;
const MAX_TEXT_CHARS = 20 * 1000;
const MAX_HTML_CHARS = 50 * 1000;

const HEX_64_PATTERN = /^[0-9a-fA-F]{64}$/;
const NOTIFICATION_ID_PATTERN = /^[A-Za-z0-9._:-]+$/;
const LOCAL_PART_PATTERN = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const DOMAIN_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD_PATTERN = /^[a-z]{2,63}$/;

function setup() {
  const props = PropertiesService.getScriptProperties();
  const existing = props.getProperty(SECRET_PROPERTY_KEY);
  let initialized = false;

  if (!existing) {
    const generated = (Utilities.getUuid() + Utilities.getUuid())
      .replace(/-/g, "")
      .toLowerCase();
    if (!HEX_64_PATTERN.test(generated)) {
      throw new Error("Failed to generate shared secret");
    }
    props.setProperty(SECRET_PROPERTY_KEY, generated);
    initialized = true;
  }

  // 呼叫 MailApp 額度查詢以觸發 Gmail 寄信授權流程（不寄出信件）。
  const remainingQuota = MailApp.getRemainingDailyQuota();
  return {
    initialized: initialized,
    hasSecret: true,
    remainingQuota: remainingQuota,
  };
}

function jsonResponse(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function hasControlChar(value) {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function bytesToHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const unsigned = bytes[i] & 0xff;
    out += (unsigned < 16 ? "0" : "") + unsigned.toString(16);
  }
  return out;
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length || a.length === 0) return false;
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  let diff = 0;
  for (let i = 0; i < left.length; i++) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

function parsePlainSingleEmail(raw) {
  if (typeof raw !== "string") return null;
  if (hasControlChar(raw)) return null;
  if (
    raw.indexOf("<") !== -1 ||
    raw.indexOf(">") !== -1 ||
    raw.indexOf(",") !== -1 ||
    raw.indexOf(";") !== -1 ||
    raw.indexOf('"') !== -1 ||
    raw.indexOf("'") !== -1
  ) {
    return null;
  }
  if (/\s/.test(raw) || raw.length === 0 || raw.length > 254) return null;
  const parts = raw.split("@");
  if (parts.length !== 2) return null;
  const local = parts[0];
  const domain = parts[1].toLowerCase();
  if (!local || local.length > 64 || !domain || domain.length > 253) {
    return null;
  }
  if (
    local.charAt(0) === "." ||
    local.charAt(local.length - 1) === "." ||
    local.indexOf("..") !== -1 ||
    !LOCAL_PART_PATTERN.test(local)
  ) {
    return null;
  }
  const labels = domain.split(".");
  if (labels.length < 2) return null;
  for (let i = 0; i < labels.length; i++) {
    if (!DOMAIN_LABEL_PATTERN.test(labels[i])) return null;
  }
  if (!TLD_PATTERN.test(labels[labels.length - 1])) return null;
  return local + "@" + domain;
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validatePayloadFields(data) {
  if (!isPlainObject(data)) return { ok: false, error: "invalid_payload" };

  if (typeof data.ts !== "number" || !Number.isSafeInteger(data.ts)) {
    return { ok: false, error: "invalid_timestamp" };
  }

  const notificationId = data.notificationId;
  if (
    typeof notificationId !== "string" ||
    notificationId.length === 0 ||
    notificationId.length > MAX_NOTIFICATION_ID_CHARS ||
    !NOTIFICATION_ID_PATTERN.test(notificationId)
  ) {
    return { ok: false, error: "invalid_notification_id" };
  }

  const to = parsePlainSingleEmail(data.to);
  if (!to) {
    return { ok: false, error: "invalid_recipient" };
  }

  const subject = data.subject;
  if (
    typeof subject !== "string" ||
    subject.trim().length === 0 ||
    subject.length > MAX_SUBJECT_CHARS ||
    hasControlChar(subject)
  ) {
    return { ok: false, error: "invalid_subject" };
  }

  const text = data.text;
  if (
    typeof text !== "string" ||
    text.trim().length === 0 ||
    text.length > MAX_TEXT_CHARS ||
    text.indexOf("\0") !== -1
  ) {
    return { ok: false, error: "invalid_text" };
  }

  const html = data.html;
  const hasHtml = html !== undefined && html !== null;
  if (hasHtml) {
    if (
      typeof html !== "string" ||
      html.trim().length === 0 ||
      html.length > MAX_HTML_CHARS ||
      html.indexOf("\0") !== -1
    ) {
      return { ok: false, error: "invalid_html" };
    }
  }

  const validated = {
    ts: data.ts,
    notificationId: notificationId,
    to: to,
    subject: subject,
    text: text,
  };
  if (hasHtml) {
    validated.html = html;
  }

  return {
    ok: true,
    value: validated,
  };
}

function cleanupExpiredDedupKeys(props, allProps, now) {
  const keys = Object.keys(allProps);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (key.indexOf(DEDUP_PREFIX) !== 0) continue;
    const savedAt = Number(allProps[key]);
    if (
      !Number.isFinite(savedAt) ||
      savedAt === 0 ||
      now - Math.abs(savedAt) > DEDUP_TTL_MS
    ) {
      props.deleteProperty(key);
    }
  }
}

function doPost(e) {
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty(SECRET_PROPERTY_KEY);
  if (typeof secret !== "string" || !HEX_64_PATTERN.test(secret)) {
    return jsonResponse({ ok: false, error: "not_configured" });
  }

  const rawContents =
    e && e.postData && typeof e.postData.contents === "string"
      ? e.postData.contents
      : "";
  if (rawContents.length === 0 || rawContents.length > MAX_ENVELOPE_CHARS) {
    return jsonResponse({ ok: false, error: "invalid_request" });
  }

  let envelope;
  try {
    envelope = JSON.parse(rawContents);
  } catch (_err) {
    return jsonResponse({ ok: false, error: "invalid_json" });
  }

  if (
    !isPlainObject(envelope) ||
    typeof envelope.payload !== "string" ||
    envelope.payload.length === 0 ||
    typeof envelope.signature !== "string" ||
    !HEX_64_PATTERN.test(envelope.signature)
  ) {
    return jsonResponse({ ok: false, error: "invalid_envelope" });
  }

  const signatureBytes = Utilities.computeHmacSha256Signature(
    envelope.payload,
    secret,
    Utilities.Charset.UTF_8,
  );
  const expectedSignature = bytesToHex(signatureBytes);
  if (!timingSafeEqualHex(envelope.signature, expectedSignature)) {
    return jsonResponse({ ok: false, error: "invalid_signature" });
  }

  let parsedPayload;
  try {
    parsedPayload = JSON.parse(envelope.payload);
  } catch (_err) {
    return jsonResponse({ ok: false, error: "invalid_payload" });
  }

  const validated = validatePayloadFields(parsedPayload);
  if (!validated.ok) {
    return jsonResponse({ ok: false, error: validated.error });
  }
  const message = validated.value;

  const preLockNow = Date.now();
  if (Math.abs(preLockNow - message.ts) > MAX_CLOCK_SKEW_MS) {
    return jsonResponse({ ok: false, error: "expired" });
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS)) {
    return jsonResponse({ ok: false, error: "busy" });
  }

  try {
    const now = Date.now();
    if (Math.abs(now - message.ts) > MAX_CLOCK_SKEW_MS) {
      return jsonResponse({ ok: false, error: "expired" });
    }

    const allProps = props.getProperties();
    cleanupExpiredDedupKeys(props, allProps, now);

    const dedupKey = DEDUP_PREFIX + message.notificationId;
    const existingRaw = allProps[dedupKey];
    if (existingRaw !== undefined) {
      const existingTime = Number(existingRaw);
      if (
        Number.isFinite(existingTime) &&
        existingTime !== 0 &&
        now - Math.abs(existingTime) <= DEDUP_TTL_MS
      ) {
        if (existingTime < 0) {
          return jsonResponse({
            ok: false,
            error: "delivery_unconfirmed",
          });
        }
        return jsonResponse({
          ok: true,
          id: message.notificationId,
          duplicate: true,
        });
      }
    }

    if (MailApp.getRemainingDailyQuota() <= 0) {
      return jsonResponse({ ok: false, error: "quota_exceeded" });
    }

    // 先寫入負數時間戳表示嘗試中／尚未確認，避免寄送失敗或狀態更新失敗時重複寄信。
    try {
      props.setProperty(dedupKey, String(-now));
    } catch (_err) {
      return jsonResponse({ ok: false, error: "state_error" });
    }

    try {
      const mailOptions = {
        to: message.to,
        subject: message.subject,
        body: message.text,
        name: SENDER_NAME,
      };
      if (typeof message.html === "string") {
        mailOptions.htmlBody = message.html;
      }
      MailApp.sendEmail(mailOptions);
    } catch (_err) {
      return jsonResponse({ ok: false, error: "send_failed" });
    }

    // 寄送成功後改寫為正數時間戳代表確認成功；若更新失敗則保留負值並回傳未確認，避免誤報成功。
    try {
      props.setProperty(dedupKey, String(now));
    } catch (_err) {
      return jsonResponse({ ok: false, error: "delivery_unconfirmed" });
    }

    return jsonResponse({
      ok: true,
      id: message.notificationId,
      duplicate: false,
    });
  } finally {
    lock.releaseLock();
  }
}
