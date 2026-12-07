"use client";
import { useActionState } from "react";
import { issueBackup } from "../../auth/recovery";
export function Backup({ en }: { en: boolean }) {
  const [code, action, pending] = useActionState(issueBackup, ""),
    t = (z: string, e: string) => (en ? e : z);
  return (
    <form id="recovery" action={action}>
      <h2>{t("一次性備援碼", "One-time recovery code")}</h2>
      <p>
        {t(
          "忘記密碼時可用。請先產生並私下保存，離開後無法再查看。重新產生或重設密碼後，舊碼失效。",
          "Generate and store this privately before you forget your password. It is shown once. Regenerating it or resetting your password invalidates the old code.",
        )}
      </p>
      <label>
        {t("目前密碼", "Current password")}
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          required
        />
      </label>
      <button disabled={pending}>
        {t("產生新的備援碼", "Generate a new code")}
      </button>
      <p role="status" style={{ overflowWrap: "anywhere" }}>
        {code === "error" ? (
          t("請確認密碼，或稍後再試。", "Check your password or try later.")
        ) : (
          <code>{code}</code>
        )}
      </p>
    </form>
  );
}
